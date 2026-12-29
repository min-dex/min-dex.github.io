import {remoteFence} from './test-remote-fence.mjs';
import {retireMedia,visibleMedia} from './media-retention.mjs';
import {beginRollbackWindow,rollback,uploadForRollback} from './rollback.mjs';
import {verifyObject} from './rollback-media.mjs';
import {readFile} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import assert from 'node:assert/strict';
if(!process.argv.includes('--remote-lab'))throw Error('explicit remote lab required');
const {APP,BUCKET,prefix,close}=await remoteFence({media:true});
const root='rollback-fixture/'+prefix+'/';
const owned=new Set();
const area=part=>{
 const base=root+part+'/';
 return {
  get:(key,opts)=>BUCKET.get(base+key,opts),head:key=>BUCKET.head(base+key),
  async put(key,data,opts){
   if(!['existing','added','retired'].includes(key))throw Error('fixture keys only');
   const full=base+key;
   const o=await BUCKET.put(full,data,{...opts,onlyIf:{etagDoesNotMatch:'*'}});
   if(o)owned.add(full);
   return o;
  },
  async list(){
   const p=await BUCKET.list({prefix:base});
   assert(!p.truncated);
   return {objects:p.objects.map(o=>({key:o.key.slice(base.length),size:o.size})),truncated:false};
  }
 };
};
const VIDEO=area('d1'),target=area('legacy'),archive=area('archive');
try{
 assert.equal((await BUCKET.list({prefix:root})).objects.length,0);
 await APP.batch((await readFile('app.sql','utf8')).split(';').filter(q=>q.trim()).map(q=>APP.prepare(q)));
 const bytes=Buffer.from('mindex-test-'+randomUUID()),mime='application/octet-stream',sha256=createHash('sha256').update(bytes).digest('hex');
 const opts={httpMetadata:{contentType:mime},sha256};
 await VIDEO.put('existing',bytes,opts);
 await APP.prepare('INSERT INTO media_objects VALUES(?,?,?,?)').bind('existing',bytes.length,sha256,mime).run();
 await beginRollbackWindow(APP);
 for(const path of ['added','retired'])await uploadForRollback(APP,VIDEO,path,bytes,mime);
 for(const path of ['existing','retired']){
  const req={path,requestId:randomUUID(),sha256};
  await retireMedia(APP,VIDEO,req);await retireMedia(APP,VIDEO,req);
  assert.equal(await visibleMedia(APP,path),null);
 }
 const pg={query:async sql=>assert.match(sql,/^(BEGIN ISOLATION LEVEL SERIALIZABLE|COMMIT)$/)};
 const run=()=>rollback({APP,VIDEO,pg,target});
 await assert.rejects(run(),/source archive required/);
 await archive.put('existing',bytes,opts);
 target.verifyArchive=async m=>{await verifyObject(archive,m);return true};
 assert.equal((await run()).copied,1);
 assert.equal((await run()).copied,0);
 assert.deepEqual((await target.list()).objects.map(o=>o.key),['added']);
 console.log('PASS remote D1 + R2 retained baseline and new deletion, missing archive rejected, retry');
}finally{
 try{
  for(const key of owned){assert(key.startsWith(root));await BUCKET.delete(key)}
  assert.equal((await BUCKET.list({prefix:root})).objects.length,0);
  console.log('PASS R2 fixture cleanup');
 }finally{await close()}
}
