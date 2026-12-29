import {retireMedia,visibleMedia} from './media-retention.mjs';
import {randomUUID} from 'node:crypto';
import {uploadForRollback} from './rollback-media.mjs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {beginRollbackWindow,rollback} from './rollback.mjs';
import {promoteMultipart,verifyObject} from './rollback-media.mjs';
const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'isolated',modules:true,
 script:'export default {fetch(){return new Response(null,{status:404})}}',
 compatibilityDate:'2026-03-01',d1Databases:['APP'],r2Buckets:['STAGE','VIDEO','TARGET']}]}));
try{
 const APP=await mf.getD1Database('APP','isolated');
 const [stage,VIDEO,target]=await Promise.all(['STAGE','VIDEO','TARGET'].map(k=>mf.getR2Bucket(k,'isolated')));
 await APP.batch((await readFile('app.sql','utf8')).split(';').filter(x=>x.trim()).map(x=>APP.prepare(x)));
 const baseline=Buffer.from('prior');
 await VIDEO.put('prior',baseline);
 await APP.prepare("INSERT INTO media_objects VALUES('prior',5,?,'image/png')").bind(createHash('sha256').update(baseline).digest('hex')).run();
 await beginRollbackWindow(APP);
 for(const sql of ['DELETE FROM media_objects',"UPDATE media_objects SET path='lost'"])
  await assert.rejects(APP.prepare(sql).run(),/protected baseline media/);
 const path='services/test/parts.mp4',mime='video/mp4';
 const upload=await stage.createMultipartUpload(path,{httpMetadata:{contentType:mime}});
 const digest=createHash('sha256'),parts=[];
 let bytes=0;
 for(let i=1;i<=8;i++){
  const chunk=Buffer.alloc(i===8?12345:8*1024*1024,i);
  bytes+=chunk.length;digest.update(chunk);
  parts.push(await upload.uploadPart(i,chunk));
 }
 await upload.complete(parts);
 const m={path,mime,bytes,sha256:digest.digest('hex')};
 const put=v=>promoteMultipart(APP,stage,VIDEO,v);
 await assert.rejects(put({...m,sha256:'0'.repeat(64)}),/checksum/);
 assert.equal(await APP.prepare('SELECT count(*) AS n FROM reverse_media').first('n'),0);
 await put(m);
 await stage.delete(path);
 await put(m);
 await assert.rejects(put({...m,bytes:1}),/conflict/);
 const deleted='services/test/retired.mp4';
 const newFile=await uploadForRollback(APP,VIDEO,deleted,baseline,mime);
 const receipt={path:deleted,sha256:newFile.sha256,requestId:randomUUID()};
 assert.ok(await visibleMedia(APP,deleted));
 await assert.rejects(retireMedia(APP,VIDEO,{...receipt,sha256:'0'.repeat(64)}),/version conflict/);
 assert.deepEqual(await retireMedia(APP,VIDEO,receipt),await retireMedia(APP,VIDEO,receipt));
 assert.equal(await visibleMedia(APP,deleted),null);
 assert.ok(await VIDEO.head(deleted));
 const pg={query:async sql=>assert.match(sql,/^(BEGIN ISOLATION LEVEL SERIALIZABLE|COMMIT)$/)};
 for(const copied of [1,0]){
  const result=await rollback({APP,VIDEO,target,pg});
  assert.deepEqual(result,{events:0,applied:0,files:1,copied});
  await verifyObject(target,m);
  assert.equal(await target.head(deleted),null);
 }
 console.log('PASS multipart bytes',bytes,'verified, protected base, corruption, replay and duplicate retry');
}finally{await mf.dispose()}
