import {isDeepStrictEqual as equal} from "node:util";
const isSame=(a,b)=>a.revision===b.revision&&equal(a.content,b.content)&&equal(a.layout,b.layout);
// Offline only. A disposable PostgreSQL source and emulated D1 + R2.
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openWorshipTestDb} from '../../tests/helpers/worship-test-db.mjs';
import {api} from './api.mjs';
import bridge from './bridge.mjs';
import {fileURLToPath} from 'node:url';
const labKey=randomUUID();
const {Miniflare,convertV4MiniflareOptions}=createRequire(import.meta.url)('miniflare');
const bytes=await fs.readFile(process.argv[2]);
assert.equal(bytes.length,946274);
const hash=b=>createHash('sha256').update(b).digest('hex');
const db=await openWorshipTestDb({requirePostgres:true});
const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'local',modules:true,
 scriptPath:fileURLToPath(new URL('lab-video.mjs',import.meta.url)),bindings:{LAB_KEY:labKey},
 compatibilityDate:'2026-03-01',d1Databases:['APP'],r2Buckets:['VIDEO']}]}));
const dest=await fs.mkdtemp(join(tmpdir(),'mx-media-test-'));
const sql=async name=>db.exec(await fs.readFile(new URL('../../migrations/'+name+'.sql',import.meta.url),'utf8'));
const first=async(q,args=[])=>(await db.query(q,args)).rows[0];
const sid=randomUUID(),key='services/'+sid+'/'+randomUUID()+'/123-lab.mp4';
try{
 const APP=await mf.getD1Database('APP','local'),VIDEO=await mf.getR2Bucket('VIDEO','local');
 await APP.batch((await fs.readFile(new URL('app.sql',import.meta.url),'utf8')).split(';').filter(x=>x.trim()).map(x=>APP.prepare(x)));
 const API=api({APP});
 const call=async(path,body,method='POST')=>bridge.fetch(new Request('https://local.invalid/rest/v1/'+path,
   {method,body:JSON.stringify(body)}),{API});
 await db.exec(`create role anon;create role authenticated;
  create table public.mindex_worship_services(id uuid primary key);
  grant select on public.mindex_worship_services to authenticated;
  create schema storage;
  create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint);
  create table storage.objects(bucket_id text,name text,primary key(bucket_id,name));
  alter table storage.objects enable row level security;
  grant usage on schema storage to authenticated;
  grant select,insert,update,delete on storage.objects to authenticated;`);
 await sql('2026-08-01-worship-media-storage');
 await sql('2026-09-23-bulletin-content-layout');
 await sql('2026-10-24-single-song-store-candidate');
 await db.exec(`create schema auth; create table auth.users(id uuid);
   create schema mindex_state_private; create table mindex_state_private.entries(scope text, revision bigint);
   insert into mindex_state_private.entries values('device',3),('session:fixture',1),('shared',2);
   create schema mindex_single_recovery; create table mindex_single_recovery.state(id text);
   create schema mindex_monitor_private; create table mindex_monitor_private.settings(id text);`);
 const {audit}=await first(await fs.readFile(new URL('replica-private-audit.sql',import.meta.url),'utf8'));
 assert.equal(audit.access.length,8);
 assert.deepEqual(audit.state.map(x=>x.revisions),[3,1,2]);
 assert(audit.access.every(x=>x.table==='public.mindex_bulletins'?x.table_select&&x.rls:!x.table_select));
 await db.query('insert into public.mindex_worship_services values($1)',[sid]);
 const songId='ccm-001';
 const save=async req=>(await first('select public.save_single_praise_record_v1($1) as result',[req])).result;
 const original=await save({requestId:randomUUID(),expectedRevision:0,
  record:{id:songId,revision:0,metadata:{title:'fixture'},content:{forms:[],audio_set:{starts:[0,3]}},relations:{same_song:[]}}});
 const bulletin=await first('insert into mindex_bulletins(service_id) values($1) returning *',[sid]);
 for(const [kind,id,body] of [['worship',sid,{service:{id:sid}}],['praise',songId,original],['bulletin',sid,bulletin]]){
  assert.equal((await API.save({kind,id,expected:0,requestId:randomUUID(),device:'seed',label:'',body})).revision,1);
 }

 const upload=()=>mf.dispatchFetch('https://local.invalid/storage/v1/object/mindex-worship-media/'+key,
  {method:'POST',headers:{'x-lab-key':labKey,apikey:'mindex-local-adapter','content-type':'video/mp4','content-length':String(bytes.length)},body:bytes});
 assert.equal((await upload()).status,200);
 assert.equal((await upload()).status,409);
 const object=await VIDEO.head(key);
 assert.equal(object.size,bytes.length);
 await APP.prepare('INSERT INTO media_objects(path,bytes,sha256,mime) VALUES(?,?,?,?)')
  .bind(key,bytes.length,hash(bytes),'video/mp4').run();
 let prior=original;
 for(const n of [1,2]){
  const req={requestId:randomUUID(),expectedRevision:n,record:{...prior,content:{...prior.content,
   forms:[{id:'v1',lyrics:'fixture '+n,part_type:'Verse'}],video:key}}};
  const send=()=>call('rpc/save_single_praise_record_v1',{req});
  prior=await (await send()).json();
  assert.equal(prior.revision,n+1);
  assert.deepEqual(await (await send()).json(),prior);
  const patch=()=>call('mindex_bulletins?service_id=eq.'+sid+'&revision=eq.'+n,
    {content:{text:'fixture '+n,media:key},layout:{spacing:n}},'PATCH');
  assert.equal((await (await patch()).json())[0].revision,n+1);
  assert.deepEqual(await (await patch()).json(),[]);
 }
 // Recover only from durable receipts and R2, never from the editing session.
 const manifest=await APP.prepare('SELECT path as key,bytes as size,sha256 as sha FROM media_objects').first();
 const restoreMedia=async m=>{
  const head=await VIDEO.head(m.key);
  assert(head,'missing object');
  const obj=await VIDEO.get(m.key,{onlyIf:{etagMatches:head.etag}});
  const stream=obj?.body;assert(stream,'missing object');
  const data=Buffer.from(await new Response(stream).arrayBuffer());
  assert.equal(data.length,m.size);
  if(hash(data)!==m.sha)throw Error('checksum');
  const path=join(dest,hash(m.key));
  try{await fs.writeFile(path,data,{flag:'wx'})}catch(e){if(e.code!=='EEXIST')throw e}
  if(hash(await fs.readFile(path))!==m.sha)throw Error('target conflict');
  await db.query("insert into storage.objects values('mindex-worship-media',$1) on conflict do nothing",[m.key]);
 };
 await db.exec('set role authenticated');
 await assert.rejects(restoreMedia({...manifest,key:key+'-missing'}),/missing object/);
 await assert.rejects(restoreMedia({...manifest,sha:'bad'}),/checksum/);
 const path=join(dest,hash(key));
 await fs.writeFile(path,'other version');
 await assert.rejects(restoreMedia(manifest),/target conflict/);
 assert.equal(await fs.readFile(path,'utf8'),'other version');
 await fs.unlink(path);
 await restoreMedia(manifest);await restoreMedia(manifest);
 assert.equal((await first('select count(*) as n from storage.objects')).n,'1');
 assert.deepEqual(await fs.readFile(path),bytes);
 await db.exec('reset role');
 const replay=async(crash=false)=>{
  const {results}=await APP.prepare("SELECT kind,id,revision,request_id FROM revisions WHERE kind IN ('praise','bulletin') AND revision>1 ORDER BY revision,kind").all();
  assert.equal(results.length,4);
  await db.exec('begin');
  try{
   for(const {kind,id,revision,request_id} of results){
    const {body}=await API.read(kind,id,revision);
    assert.equal(body.revision,revision);
    if(kind==='praise'){
     assert.equal(body.content.video,key);
     const result=await save({requestId:request_id,expectedRevision:revision-1,record:{...body,revision:revision-1}});
     assert.deepEqual(result,body);
     if(crash)throw Error("simulated interruption");
    }else{
     assert.equal(body.content.media,key);
     await db.exec('set local role authenticated');
     const old=await first('select * from mindex_bulletins where service_id=$1 for update',[id]);
     if(old.revision===revision-1){
      const row=await first('update mindex_bulletins set content=$1,layout=$2 where service_id=$3 and revision=$4 returning *',[body.content,body.layout,id,revision-1]);
      assert.equal(row.revision,revision);
      assert.deepEqual(row.content,body.content);assert.deepEqual(row.layout,body.layout);
     }else{
      const known=(await API.read(kind,id,old.revision))?.body;
      if(!known||old.revision<revision||!isSame(old,known))throw Error('bulletin conflict');
     }
     await db.exec('reset role');
    }
   }
   await db.exec('commit');
  }catch(e){await db.exec('rollback');throw e}
 };
 await db.query("update mindex_bulletins set content='{\"other\":true}' where service_id=$1",[sid]);
 await assert.rejects(replay(),/bulletin conflict/);
 assert.deepEqual((await first('select content from mindex_bulletins')).content,{other:true});
 await db.query('delete from mindex_bulletins where service_id=$1',[sid]);
 await db.query('insert into mindex_bulletins(service_id) values($1)',[sid]);
 await assert.rejects(replay(true),/simulated interruption/);
 assert.equal((await first('select revision from mindex_bulletins')).revision,1);
 assert.deepEqual((await first('select get_single_praise_records_v1($1) as data',[[songId]])).data[0],original);
 await replay();await replay();
 const song=(await first('select get_single_praise_records_v1($1) as data',[[songId]])).data[0];
 assert.deepEqual(song,(await API.read('praise',songId)).body);
 assert(isSame(await first('select * from mindex_bulletins'),(await API.read('bulletin',sid)).body));
 console.log('PASS PostgreSQL -> D1 -> PostgreSQL, praise + bulletin revisions 1/2/3, replay, conflict, R2 bytes, missing/corrupt/collision');
}finally{await mf.dispose();await db.close();await fs.rm(dest,{recursive:true,force:true})}
