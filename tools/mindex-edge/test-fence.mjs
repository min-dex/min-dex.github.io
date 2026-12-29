import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {api} from './api.mjs';
import bridge from './bridge.mjs';
import {drain,mirrorRevision} from './drain.mjs';
import {editorRollback,beginRollbackWindow,rollback} from './rollback.mjs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {randomUUID,createHash} from 'node:crypto';
import {openWorshipTestDb} from '../../tests/helpers/worship-test-db.mjs';
import {seedWorship} from './worship-fixture.mjs';
const db=await openWorshipTestDb({requirePostgres:true});
const one=async(q,args=[],client=db)=>Object.values((await client.query(q,args)).rows[0])[0];
const sid=randomUUID();
const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'isolated',modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}',compatibilityDate:'2026-03-01',d1Databases:['APP'],r2Buckets:['VIDEO','TARGET']}]}));
try{
 await seedWorship({db,scalar:one,sid,section:randomUUID(),element:randomUUID(),slide:randomUUID(),song:randomUUID(),version:randomUUID()});
 await db.exec(`create schema storage; create table storage.objects(bucket_id text,name text);
 create table if not exists public.mindex_sunday_calendar(id uuid);
 create schema mindex_state_private;create table mindex_state_private.entries(owner_hash text,scope text,key text,value text,revision bigint,request_id uuid,request_digest text,updated_at timestamptz default now(),primary key(owner_hash,scope,key));
 `);
 for(const f of ['2026-09-23-bulletin-content-layout','2026-10-24-single-song-store-candidate','2026-10-16-bulletin-templates','2026-12-05-bulletin-monthly-schedule'])
  await db.exec(await readFile('../../migrations/'+f+'.sql','utf8'));
 const token='a'.repeat(64),digest=x=>createHash('sha256').update(x).digest('hex'),owner=digest(token);
 const old={owner_hash:owner,scope:'device',key:'mindex.atomic.pending.v2:demo',revision:7,value:'old',request_id:randomUUID()};
 await db.query('insert into mindex_state_private.entries(owner_hash,scope,key,value,revision,request_id) values($1,$2,$3,$4,$5,$6)',[owner,'device',old.key,old.value,old.revision,old.request_id]);
 await db.exec(await readFile('legacy-fence.sql','utf8'));
 const APP=await mf.getD1Database('APP','isolated');
 const VIDEO=await mf.getR2Bucket('VIDEO','isolated'),target=await mf.getR2Bucket('TARGET','isolated');
 await APP.batch((await readFile('app.sql','utf8')).split(';').filter(x=>x.trim()).map(x=>APP.prepare(x)));
 const read=()=>one('select public.get_worship_service_v1($1)',[sid]);
 async function sync(){
  const body=await read();
  await mirrorRevision(APP,{kind:'worship',id:sid,revision:Number(body.revision),body,label:body.service.title});
  return true;
 }
 await sync();
 const a=await db.connect(),b=await db.connect();
 const update="update mindex_cutover.control set frozen=true where singleton";
 const save="select public.save_worship_service_v1($1)";
 const req={protocolVersion:1,serviceId:sid,requestId:randomUUID(),expectedRevision:'1',metadataPatch:{title:'legacy committed'},document:{sourceText:'draft'}};
 await a.query('begin');await a.query('set local role anon');
 assert.equal((await one(save,[req],a)).committedRevision,'2');
 let locked=false;
 const barrier=b.query(update).then(()=>locked=true);
 await new Promise(r=>setTimeout(r,120));
 assert.equal(locked,false);
 await a.query('commit'); await barrier;
 assert.ok(await one("select count(*)::int from mindex_cutover.dirty where relation_name='public.mindex_worship_services'"));
 const pending={...req,expectedRevision:'2',requestId:randomUUID(),metadataPatch:{title:'pending'}};
 await assert.rejects(db.query(save,[pending]),/MINDEX_UPDATE_REQUIRED/);

 assert.equal((await read()).service.title,'legacy committed');
 for(const q of ["insert into storage.objects values('mindex-worship-media','a')","insert into mindex_state_private.entries values('owner','device','x')","insert into mindex_bulletins(service_id) values('"+sid+"')"])
  await assert.rejects(db.query(q),/MINDEX_UPDATE_REQUIRED/);
 await db.query("insert into storage.objects values('unrelated','a')");
 await assert.rejects(drain(db,async()=>{await sync();throw Error('lost ack')}),/lost ack/);
 const result=await drain(db,async({relation,key})=>{
  assert.equal(relation,'public.mindex_worship_services');assert.equal(key.id,sid);return sync();
 },{requireFrozen:true});
 assert.equal(result.pending,0);
 const raw=Buffer.from(JSON.stringify(old));
 await APP.prepare('INSERT INTO imported_state VALUES(?,?,?,?,?,?)').bind(owner,'device',old.key,7,digest(raw),gzipSync(raw)).run();
 await beginRollbackWindow(APP);
 const API=api({APP,ROLLBACK_CAPTURE:'1',worshipReplay:true});
 const blockedRequest=new Request('https://local.invalid/rest/v1/rpc/save_worship_service_v1',{method:'POST',headers:{'x-device':owner},body:'{}'});
 assert.equal((await bridge.fetch(blockedRequest,{API,requireDevice:true})).status,403);
 const write=async req=>(await bridge.fetch(new Request('https://local.invalid/rest/v1/rpc/save_worship_service_v1',{method:'POST',body:JSON.stringify({req})}),{API,requireDevice:true,verifiedDevice:owner})).json();
 const rpc=async(name,params)=>(await bridge.fetch(new Request('https://local.invalid/rest/v1/rpc/'+name,{method:'POST',body:JSON.stringify(params)}),{API})).json();
 const prepare={p_token:token,p_pending_key:old.key,p_pending_revision:'7',p_pending_id:randomUUID(),
  p_pending_value:JSON.stringify({request:{serviceId:sid}}),p_latest_key:'mindex.worshipRecoverySnapshot.latest.v1.'+sid,
  p_latest_value:JSON.stringify({serviceId:sid,content:'PENDING'}),p_latest_revision:'0',p_latest_id:randomUUID()};
 const prepared=await rpc('mindex_worship_snapshot_prepare_v1',prepare);
 assert.equal(prepared.prepare?.revision,'8');
 assert.deepEqual(await rpc('mindex_worship_snapshot_prepare_v1',prepare),prepared);
 assert.equal((await rpc('mindex_state_read_v1',{p_token:'b'.repeat(64),p_scope:'device'})).length,0);
 const next={...pending,requestId:randomUUID(),metadataPatch:{title:'D1 saved'}};
 assert.equal((await write(next)).committedRevision,'3');
 assert.equal((await write(next)).replayed,true);
 assert.equal((await write(pending)).message,'REVISION_CONFLICT');
 assert.equal((await API.drafts(owner,'worship',sid)).length,1);
 assert.equal((await API.drafts(digest('b'.repeat(64)),'worship',sid)).length,0);
 assert.equal((await API.drafts('preview','worship',sid)).length,0);
 assert.equal((await read()).revision,'2');
 await db.exec("create function pause_replay() returns trigger language plpgsql as $$begin raise exception 'crash';end$$; create trigger pause_replay before update on mindex_worship_services for each row execute function pause_replay()");
 const restore=()=>rollback({APP,VIDEO,target,pg:db,legacyFence:true});
 await assert.rejects(restore(),/crash/);
 assert.equal(await one('select frozen from mindex_cutover.control'),true);
 assert.equal(await one('select value from mindex_state_private.entries where key=$1',[old.key]),'old');
 const opts={APP,VIDEO,target};
 const script=await editorRollback(opts,{commit:true});
 const client=await db.connect();
 try{
  await assert.rejects(client.query(script),/crash/);
  await client.query('rollback');
  assert.equal(await one('select frozen from mindex_cutover.control'),true);
  assert.equal(await one('select value from mindex_state_private.entries where key=$1',[old.key]),'old');
 }finally{await client.end()}
 await db.exec('drop trigger pause_replay on mindex_worship_services');
 await db.exec(await editorRollback(opts));
 assert.equal(await one('select frozen from mindex_cutover.control'),true);
 await db.exec(script);
 const again=await db.connect();
 try{
  await assert.rejects(again.query(script),/legacy fence not held/);
  await again.query('rollback');
 }finally{await again.end()}
 assert.equal(await one('select value from mindex_state_private.entries where key=$1',[old.key]),prepare.p_pending_value);
 assert.equal(await one('select value from mindex_state_private.entries where key=$1',[prepare.p_latest_key]),prepare.p_latest_value);
 assert.equal((await read()).service.title,'D1 saved');
 assert.equal(await one('select frozen from mindex_cutover.control'),false);
 await assert.rejects(db.query(save,[pending]),/REVISION_CONFLICT/);
 pending.expectedRevision='3';pending.requestId=randomUUID();
 assert.equal((await one(save,[pending])).committedRevision,'4');
 assert.equal((await one(save,[pending])).replayed,true);
 assert.equal((await read()).revision,'4');
 console.log('PASS in-flight legacy write, barrier, stale client block, unrelated bucket, rollback retry and replay');
}finally{await mf.dispose();await db.close()}
