import {createHash} from 'node:crypto';
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const hash=b=>createHash('sha256').update(b).digest('hex');
// Call only after the existing upload authorization and file validation.
// Reserve before PUT. An interrupted PUT is recoverable from the same immutable key.
export async function uploadForRollback(db,bucket,path,bytes,mime){
 check(path && !path.startsWith('/') && !path.split('/').some(s=>!s||s==='.'||s==='..') && !path.includes('\\'),'invalid path');
 check(bytes instanceof Uint8Array && bytes.length>0 && mime,'invalid upload');
 const sha=hash(bytes);
 await db.prepare('INSERT INTO reverse_media SELECT ?,?,?,?,0 WHERE (SELECT sealed FROM reverse_window)=0 AND NOT EXISTS(SELECT 1 FROM media_objects WHERE path=?) ON CONFLICT(path) DO NOTHING')
  .bind(path,bytes.length,sha,mime,path).run();
 const entry=await db.prepare('SELECT * FROM reverse_media WHERE path=?').bind(path).first();
 check(entry && entry.sha256===sha && entry.mime===mime,'media conflict or sealed');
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
