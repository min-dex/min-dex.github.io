// No remote bindings. This uses the same PG functions, REST adapter and D1 batches as the domain tests.
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import {createRequire} from 'node:module';
import {openWorshipTestDb} from '../../tests/helpers/worship-test-db.mjs';
import {seedWorship} from './worship-fixture.mjs';
import gateway from './device-access.mjs';
import {api} from './api.mjs';
import {editorRollback,beginRollbackWindow,uploadForRollback,rollback,storageTarget} from './rollback.mjs';
const {Miniflare,convertV4MiniflareOptions}=createRequire(import.meta.url)('miniflare');
const mf=new Miniflare(convertV4MiniflareOptions({workers:[
 {name:'caller',modules:true,compatibilityDate:'2026-03-01',serviceBindings:{API:'lab'},
  script:`export default {async fetch(req,env){
   const path=new URL(req.url).pathname.slice(1);
   if(path==='upload')return Response.json(await env.API.uploadForRollback(req.headers.get('path'),new Uint8Array(await req.arrayBuffer()),'video/mp4'));
   return Response.json(await env.API[path](...await req.json()));
  }}`},
 {name:'lab',compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],bindings:{ROLLBACK_CAPTURE:'1'},
  modules:['worker.mjs','api.mjs','rollback-media.mjs'].map(path=>({type:'ESModule',path})),
  d1Databases:['APP'],r2Buckets:['VIDEO','TARGET']}
]}));
const db=await openWorshipTestDb({requirePostgres:true});
const scalar=async(sql,args=[])=>Object.values((await db.query(sql,args)).rows[0])[0];
const sid=randomUUID(),element=randomUUID(),songId='ccm-001';
const key='services/'+sid+'/test.mp4';
const bytes=await fs.readFile(new URL('../../tests/fixtures/media-fit-landscape.mp4',import.meta.url));
try{
 const APP=await mf.getD1Database('APP','lab');
 const VIDEO=await mf.getR2Bucket('VIDEO','lab'),target=await mf.getR2Bucket('TARGET','lab');
 await APP.batch((await fs.readFile(new URL('app.sql',import.meta.url),'utf8')).split(';').filter(x=>x.trim()).map(x=>APP.prepare(x)));
 const original=await seedWorship({db,scalar,sid,element,section:randomUUID(),slide:randomUUID(),song:randomUUID(),version:randomUUID()});
 for(const file of ['2026-09-23-bulletin-content-layout','2026-10-24-single-song-store-candidate','2026-10-16-bulletin-templates','2026-12-05-bulletin-monthly-schedule'])
  await db.exec(await fs.readFile(new URL('../../migrations/'+file+'.sql',import.meta.url),'utf8'));
 if(process.argv.includes('--legacy')){
  await db.query('UPDATE mindex_worship_services SET save_revision=0 WHERE id=$1',[sid]);
  original.service.save_revision=0;
 }
 const song=await scalar('select public.save_single_praise_record_v1($1)',[{requestId:randomUUID(),expectedRevision:0,
  record:{id:songId,revision:0,metadata:{title:'sample'},content:{forms:[]}}}]);
 const bulletin=(await db.query('insert into mindex_bulletins(service_id) values($1) returning *',[sid])).rows[0];
 for(const [kind,id,body] of [['worship',sid,original],['praise',songId,song],['bulletin',sid,bulletin]])
  await api({APP}).save({kind,id,expected:0,requestId:randomUUID(),device:'seed',label:'',body});
 const calendarId=randomUUID();
 const calendarWrite=expected=>api({APP}).save({kind:'calendar',id:calendarId,expected,
   requestId:randomUUID(),device:'seed',label:'',body:{preacher:'fixture-'+expected}});
 assert.equal((await calendarWrite(0)).revision,1);
 await beginRollbackWindow(APP);
 await assert.rejects(calendarWrite(1),/unsupported rollback scope/);
 await assert.rejects(APP.prepare("DELETE FROM heads WHERE kind='calendar'").run(),/unsupported rollback deletion/);
 assert.equal((await api({APP}).read('calendar',calendarId)).body.preacher,'fixture-0');
 assert.equal(await APP.prepare("SELECT count(*) AS n FROM revisions WHERE kind='calendar'").first('n'),1);
 const API=Object.fromEntries(['save','read','drafts','revision'].map(method=>[method,async(...args)=>{
  const r=await mf.dispatchFetch('http://caller.local/'+method,{method:'POST',body:JSON.stringify(args)});
  if(!r.ok)throw Error('rejected');
  return r.json();
 }]));
 const origin='https://local.invalid';
 const dispatch=(path,body,method='POST',current=true)=>gateway.fetch(new Request(origin+'/rest/v1/'+path,
  {method,headers:{origin,'x-mindex-device':'a'.repeat(64),'content-type':'application/json',...(current?{'x-mindex-write':'1'}:{})},body:JSON.stringify(body)}),{API,APP_ORIGIN:origin});
 const call=async(...args)=>{
  const r=await dispatch(...args),result=await r.json();
  assert(r.ok,result.message);return result;
 };
 for(const path of ['rpc/save_worship_service_v1','rpc/save_single_praise_record_v1','mindex_bulletins','mindex_bulletin_templates','mindex_bulletin_monthly_schedules']){
  const r=await dispatch(path,{},'POST',false);
  assert.equal(r.status,409);assert.equal((await r.json()).code,'MINDEX_UPDATE_REQUIRED');
 }
 console.log('PASS legacy writes blocked for worship, praise, bulletin, templates and schedules');
 const upload=async()=>{
  const r=await mf.dispatchFetch('http://caller.local/upload',{method:'POST',headers:{path:key},body:bytes});
  assert.equal(r.status,200);
  assert.equal((await r.json()).path,key);
 };
 await upload();await upload();
 assert.equal(await APP.prepare('SELECT count(*) FROM media_objects').first('count(*)'),1);
 // Recreate a crash between R2 PUT and atomic publication of both manifest rows.
 await APP.batch([APP.prepare('DELETE FROM media_objects WHERE path=?').bind(key),
  APP.prepare('UPDATE reverse_media SET ready=0 WHERE path=?').bind(key)]);
 await assert.rejects(uploadForRollback(APP,VIDEO,key,Buffer.from('other'),'video/mp4'),/conflict/);
 for(const n of [1,2]){
  const req={protocolVersion:1,serviceId:sid,requestId:randomUUID(),expectedRevision:String(n),
   metadataPatch:{title:'title '+n},elementPatches:[{id:element,patch:{title:'updated '+n,config:{key}}}],
   document:{sourceText:'document '+n,keep:true}};
  const save=()=>call('rpc/save_worship_service_v1',{req});
  assert.equal((await save()).committedRevision,String(n+1));assert((await save()).replayed);
  const update={requestId:randomUUID(),expectedRevision:n,record:{...song,revision:n,content:{video:key,forms:[{part_type:'Verse',lyrics:'test '+n}]}}};
  const praise=()=>call('rpc/save_single_praise_record_v1',{req:update});
  assert.equal((await praise()).revision,n+1);assert.equal((await praise()).revision,n+1);
  const patch=()=>call('mindex_bulletins?service_id=eq.'+sid+'&revision=eq.'+n,{content:{video:key,text:'text '+n},layout:{spacing:n}},'PATCH');
  assert.equal((await patch())[0].revision,n+1);assert.deepEqual(await patch(),[]);
 }
 const added={requestId:randomUUID(),expectedRevision:0,record:{...song,id:'ccm-002',revision:0}};
 assert.equal((await call('rpc/save_single_praise_record_v1',{req:added})).revision,1);
 const template={template_key:'children',department:'children',title:'sample',effective_from:'2026-12-25',layout:{},common:{keep:true}};
 assert.equal((await call('mindex_bulletin_templates',template))[0].revision,1);
 assert.equal((await call('mindex_bulletin_templates?template_key=eq.children&revision=eq.1',{common:{keep:false}},'PATCH'))[0].revision,2);
 assert.equal((await call('mindex_bulletin_monthly_schedules',{month:'2026-12',events:'first'}))[0].revision,1);
 assert.equal((await call('mindex_bulletin_monthly_schedules?month=eq.2026-12&revision=eq.1',{events:'second'},'PATCH'))[0].revision,2);
 // Emulate the Storage SDK over a separate bucket, including a lost acknowledgement.
 let lost=true;
 const storage=storageTarget({
  async download(path){
   const o=await target.get(path);
   if(!o)return {error:{statusCode:'404'}};
   return {data:new Blob([await o.arrayBuffer()],{type:o.httpMetadata.contentType})};
  },
  async upload(path,data,{upsert,contentType}){
   assert.equal(upsert,false);
   assert(await target.put(path,data,{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType}}));
   if(lost){lost=false;throw Error('lost storage acknowledgement')}
   return {error:null};
  }
 });
 const run=()=>rollback({APP,VIDEO,target:storage,pg:db});
 const count=async()=>scalar('select save_revision::int from mindex_worship_services where id=$1',[sid]);
 await APP.prepare('UPDATE reverse_events SET seq=19 WHERE seq=11').run();
 await assert.rejects(run(),/missing revision/);
 await APP.prepare('UPDATE reverse_events SET seq=11 WHERE seq=19').run();
 // A partial response or corrupt snapshot must stop the attempt. A later retry
 // must consult D1 again, even when the same immutable keys were just loaded.
 for(const fault of ['short','corrupt']){
  let hit=false;
  const faulty={prepare:q=>APP.prepare(q),async batch(queries){
   const batch=await APP.batch(queries);
   if(!hit&&batch[0]?.results?.[0]?.packed){
    hit=true;
    if(fault==='short')return batch.slice(1);
    batch[0].results[0].sha256='bad';
   }
   return batch;
  }};
  await assert.rejects(editorRollback({APP:faulty,VIDEO,target:storage}),fault==='short'?/short rollback batch/:/INVALID_SNAPSHOT/);
  assert(hit);
  assert.equal(await count(),original.service.save_revision??1);
 }
 console.log('PASS truncated and corrupt rollback batches rejected');
 const blockedResponse=await dispatch('mindex_bulletins?service_id=eq.'+sid+'&revision=eq.3',{content:{test:true},layout:{}},'PATCH');
 assert(!blockedResponse.ok);const blocked=await blockedResponse.json();assert(blocked.code);assert.equal(await API.revision('bulletin',sid),3);
 assert.equal((await API.drafts(createHash('sha256').update('a'.repeat(64)).digest('hex'),'bulletin',sid)).length,1);
 await assert.rejects(uploadForRollback(APP,VIDEO,key+'2',bytes,'video/mp4'),/sealed/);
 await VIDEO.put('orphan',bytes);await assert.rejects(run(),/untracked/);await VIDEO.delete('orphan');
 await VIDEO.delete(key);await assert.rejects(run(),/missing/);
 const put=b=>VIDEO.put(key,b,{httpMetadata:{contentType:'video/mp4'}});
 await put(Buffer.alloc(bytes.length));await assert.rejects(run(),/checksum/);await put(bytes);
 await target.put(key,Buffer.alloc(bytes.length),{httpMetadata:{contentType:'video/mp4'}});
 await assert.rejects(run(),/checksum/);assert.equal(await count(),original.service.save_revision??1);
 await target.delete(key);
 await assert.rejects(run(),/lost storage acknowledgement/);
 assert.equal(await count(),original.service.save_revision??1);
 assert.equal((await target.list()).objects.length,1);
 await db.query("update mindex_bulletins set content='{\"conflict\":true}' where service_id=$1",[sid]);
 await assert.rejects(run(),/source conflict/);
 assert.equal(await count(),original.service.save_revision??1);
 assert.deepEqual(await scalar('select content from mindex_bulletins'),{conflict:true});
 await db.query('delete from mindex_bulletins where service_id=$1',[sid]);
 await db.query('insert into mindex_bulletins(service_id) values($1)',[sid]);
 await db.exec("create function interrupt() returns trigger language plpgsql as $$begin raise exception 'interrupted';end$$;create trigger stop before update on mindex_bulletins for each row execute function interrupt()");
 await assert.rejects(run(),/interrupted/);
 assert.equal(await count(),original.service.save_revision??1);
 assert.deepEqual((await scalar('select get_single_praise_records_v1($1)',[[songId]]))[0],song);
 await db.exec('drop trigger stop on mindex_bulletins');
 await db.exec('create schema mindex_cutover;create table mindex_cutover.control(singleton boolean,frozen boolean);insert into mindex_cutover.control values(true,true)');
 await db.exec(await editorRollback({APP,VIDEO,target:storage}));
 assert.equal(await count(),original.service.save_revision??1);
 assert.deepEqual(await run(),{events:11,applied:11,files:1,copied:0});
 assert.deepEqual(await run(),{events:11,applied:0,files:1,copied:0});
 const restored=await scalar('select public.get_worship_service_v1($1)',[sid]);
 assert.equal(restored.service.source_ref.mindexServiceDocument.sourceText,'document 2');
 assert.equal(restored.elements[0].config.key,key);
 assert.equal(restored.slides[0].body,original.slides[0].body);
 assert.deepEqual((await scalar('select get_single_praise_records_v1($1)',[[songId]]))[0],(await API.read('praise',songId)).body);
 assert.deepEqual(await scalar('select layout from mindex_bulletins'),{spacing:2});
 assert.deepEqual(Buffer.from(await (await target.get(key)).arrayBuffer()),bytes);
 assert.equal((await target.list()).objects.length,1);
 assert.equal(await scalar('select events from mindex_bulletin_monthly_schedules'),'second');
 assert.deepEqual(await scalar('select common from mindex_bulletin_templates'),{keep:false});
 assert.equal(await scalar('select count(*)::int from mindex_single_song.records'),2);
 console.log('PASS 11 committed revisions, media, gap, corruption, conflict, crash and no-op retry');
}finally{await mf.dispose();await db.close()}
