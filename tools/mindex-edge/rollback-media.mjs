import {createHash} from 'node:crypto';
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const hash=b=>createHash('sha256').update(b).digest('hex');
// Call only after the existing upload authorization and file validation.
// Reserve before PUT. An interrupted PUT is recoverable from the same immutable key.
export async function uploadForRollback(db,bucket,path,bytes,mime){
 check(bytes instanceof Uint8Array,'invalid upload');
 const sha=hash(bytes);
 const entry=await reserve(db,path,bytes.length,mime,sha);
 if(!entry.ready)await bucket.put(path,bytes,{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:mime},sha256:sha});
 await verifyObject(bucket,entry);
 if(!entry.ready)await publishMedia(db,entry);
 return {path,sha256:sha};
}
export async function verifyObject(bucket,m){
 const o=await bucket.get(m.path);
 check(o?.size===m.bytes && o.httpMetadata?.contentType===m.mime,'missing or invalid media');
 const digest=createHash('sha256');
 for await(const chunk of o.body)digest.update(chunk);
 check(digest.digest('hex')===m.sha256,'media checksum');
 return o.etag;
}

export async function publishMedia(db,m){
 // Publish only verified bytes. Concurrent completion of the same reservation is idempotent.
 await db.batch([
  db.prepare('INSERT INTO media_objects(path,bytes,sha256,mime) SELECT path,bytes,sha256,mime FROM reverse_media WHERE path=? AND ready=0').bind(m.path),
  db.prepare('UPDATE reverse_media SET ready=1 WHERE path=? AND sha256=?').bind(m.path,m.sha256)
 ]);
}

export async function reserve(db,path,size,mime,sha){
 check(path && !path.startsWith('/') && !path.split('/').some(s=>!s||s==='.'||s==='..') && !path.includes('\\'),'invalid path');
 check(Number.isSafeInteger(size) && size>0 && mime && /^[0-9a-f]{64}$/.test(sha),'invalid upload');
 await db.prepare('INSERT INTO reverse_media SELECT ?,?,?,?,0 WHERE (SELECT sealed FROM reverse_window)=0 AND NOT EXISTS(SELECT 1 FROM media_objects WHERE path=?) ON CONFLICT(path) DO NOTHING')
  .bind(path,size,sha,mime,path).run();
 const entry=await db.prepare('SELECT * FROM reverse_media WHERE path=?').bind(path).first();
 check(entry && entry.bytes===size && entry.sha256===sha && entry.mime===mime,'media conflict or sealed');
 return entry;
}

// Trusted offline coordinator only. Multipart parts land in a separate private
// bucket. Never complete a multipart upload over an existing final object.
export async function promoteMultipart(db,staging,bucket,manifest){
 const {path,bytes,mime,sha256}=manifest;
 check(staging!==bucket,'separate staging required');
 const prior=await db.prepare('SELECT * FROM reverse_media WHERE path=?').bind(path).first();
 if(prior?.ready){
  check(prior.bytes===bytes && prior.sha256===sha256 && prior.mime===mime,'media conflict');
  await verifyObject(bucket,prior);
  return {path,sha256};
 }
 const etag=await verifyObject(staging,manifest);
 const entry=await reserve(db,path,bytes,mime,sha256);
 if(!entry.ready && !(await bucket.head(path))){
  const o=await staging.get(path,{onlyIf:{etagMatches:etag}});
  check(o?.body,'staged media changed');
  await bucket.put(path,o.body,{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:mime},sha256});
 }
 await verifyObject(bucket,entry);
 if(!entry.ready)await publishMedia(db,entry);
 return {path,sha256};
}
