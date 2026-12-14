import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {openWorshipTestDb} from './helpers/worship-test-db.mjs';
import {createServerState} from '../mindex.server-state.mjs';
import {createWorshipStore} from '../mindex.worship-store.mjs';
const db=await openWorshipTestDb({requirePostgres:true});
try{
 await db.exec('create role anon;create role authenticated;create schema extensions;create extension pgcrypto with schema extensions;');
 await db.exec(await fs.readFile(new URL('../migrations/2026-10-19-server-client-state.sql',import.meta.url),'utf8'));
 await db.exec('set role anon');
 const token='a'.repeat(64),other='b'.repeat(64),id='11111111-1111-4111-8111-111111111111';
 const read=async t=>(await db.query('select public.mindex_state_read_v1($1,$2) data',[t,'device'])).rows[0].data;
 const put=async(t,key,value,revision,req=id,scope='device')=>(await db.query('select public.mindex_state_write_v1($1,$2,$3,$4,$5,$6) data',[t,scope,key,value,revision,req])).rows[0].data;
 assert.equal((await put(token,'mindex.draft','private','0')).revision,'1');
 assert.deepEqual(await read(other),[]);assert.equal((await read(token))[0].value,'private');
 assert.equal((await put(token,'mindex.draft','private','0')).revision,'1');
 await assert.rejects(put(token,'mindex.draft','different','0'),/REUSED/);
 await assert.rejects(put(token,'mindex.draft','private','1'),/REUSED/);
 await assert.rejects(put(token,'mindex.draft','stale','0','22222222-2222-4222-8222-222222222222'),/CONFLICT/);
 await assert.rejects(put(token,'mindex.draft','public','0',id,'shared'),/PRIVATE_STATE_REQUIRED/);
 await assert.rejects(db.query('select * from mindex_state_private.entries'),/permission denied/);
 await assert.rejects(put('short','mindex.draft','x','0'),/INVALID_STATE_SCOPE/);
 await assert.rejects(put(token,'mindex.auth.token','secret','0'),/INVALID_STATE_VALUE/);
 // The real client uses the project URL inside its atomic journal identifier.
 const project='https://fixtureproject.supabase.co',serviceId='33333333-3333-4333-8333-333333333333';
 const journalKey=`mindex.atomic.pending.v2:${JSON.stringify([project,serviceId])}`;
 await assert.rejects(put(token,journalKey,'request','0'),/INVALID_STATE_VALUE/);
 // Exercise the actual server-state and worship-store chain, not only a copied key.
 const stateRpc=async(name,args)=>{
  try{return {data:name==='mindex_state_read_v1'?await read(args.p_token):
   await put(args.p_token,args.p_key,args.p_value,args.p_revision,args.p_request_id,args.p_scope)}}
  catch(error){return {error}}
 };
 const server=createServerState({rpc:stateRpc,token,scope:'device'});await server.load();
 let writes=0;
 const worship=createWorshipStore({namespace:project,journal:server,methods:{save:'fixture_save'},rpc:async()=>{
  writes++;
  assert.ok(JSON.parse(server.getItem(journalKey)).request.requestId);
  return {data:{replayed:false,committedRevision:'2',deleted:false,aggregate:{service:{id:serviceId},revision:'2'}}};
 }});
 worship.acceptRead(serviceId,{service:{id:serviceId},revision:'1'});
 await assert.rejects(worship.save('save',{serviceId,expectedRevision:'1'}),
  error=>error.message==='JOURNAL_NOT_CONFIRMED'&&error.cause.message==='INVALID_STATE_VALUE');
 assert.equal(writes,0);
 assert.deepEqual(server.pendingKeys(),[journalKey]);
 await db.exec('reset role');
 const migration=await fs.readFile(new URL('../migrations/2026-10-21-state-journal-project-key.sql',import.meta.url),'utf8');
 await db.exec(migration);await db.exec(migration); // safe deployment replay
 await db.exec('set role anon');
 await server.retry(journalKey); // same request, no deletion or new identity
 const pendingId=worship.pending(serviceId).request.requestId;
 await server.load();
 assert.equal(worship.pending(serviceId).request.requestId,pendingId);
 await worship.retry(serviceId);
 assert.equal(writes,1);assert.equal(server.getItem(journalKey),null);
 assert.equal((await read(token)).find(row=>row.key===journalKey).value,null);
 const creationKey=`mindex.atomic.creation.v1:${project}:${JSON.stringify({date:'2026-10-25',type:'youth'})}`;
 assert.equal((await put(token,creationKey,serviceId,'0')).value,serviceId);
 for(const key of ['mindex.supabase.anonKey','mindex.auth.token','mindex.credential','mindex.monitor.deviceReporter',
  journalKey+':auth',journalKey+':supabase.anonKey','mindex.other:https://fixtureproject.supabase.co',
  'mindex.atomic.creation.v1:https://fixtureproject.supabase.co.evil:auth']){
  await assert.rejects(put(token,key,'secret','0'),/INVALID_STATE_VALUE/);
 }
 await assert.rejects(put(token,journalKey,'x','0',id,'shared'),/PRIVATE_STATE_REQUIRED/);
 await assert.rejects(db.query('select * from mindex_state_private.entries'),/permission denied/);
 assert.deepEqual(await read(other),[]);
 const moreKeys=[
  `mindex.department.pending.v1:${JSON.stringify([project,serviceId,'youth_prayer'])}`,
  `mindex.bulletin.v1:${project}:${serviceId}`,
  `mindex.bulletin.v1:${project}:${serviceId}:recovery`,
  `mindex.bulletin.v1:${project}:${serviceId}:handoff-recovery:${serviceId}`,
  `mindex.bulletin.template:${project}:young-adult`,
 ];
 for(const key of moreKeys)await assert.rejects(server.setItem(key,'preserved draft'),/INVALID_STATE_VALUE/);
 const before=await read(token);
 await db.exec('reset role');
 const followup=await fs.readFile(new URL('../migrations/2026-10-21-state-department-bulletin-keys.sql',import.meta.url),'utf8');
 await db.exec(followup);await db.exec(followup);
 await db.exec('set role anon');
 assert.deepEqual(await read(token),before); // schema-only repair preserves every stored row
 for(const key of moreKeys){
  await server.retry(key);
  assert.equal(server.getItem(key),'preserved draft');
  for(const suffix of [':auth.token',':credential',':supabase.anonKey',':deviceReporter'])
   await assert.rejects(put(token,key+suffix,'secret','0'),/INVALID_STATE_VALUE/);
  await assert.rejects(put(token,key,'fixture','0',id,'shared'),/PRIVATE_STATE_REQUIRED/);
 }
 for(const key of ['mindex.bulletin.other:'+project, 'mindex.department.other:'+project,
  'mindex.bulletin.v1:https://fixtureproject.supabase.co.evil:x','mindex.bulletin.v1:https://auth.supabase.co:x']){
  // A valid hostname can contain a secret-like substring; only the hostname is exempt.
  if(key.includes('https://auth.supabase.co:'))assert.equal((await put(token,key,'fixture','0')).value,'fixture');
  else await assert.rejects(put(token,key,'fixture','0'),/INVALID_STATE_VALUE/);
 }
 await assert.rejects(db.query('select * from mindex_state_private.entries'),/permission denied/);
 assert.deepEqual(await read(other),[]);
 console.log('PASS department + bulletin: five failed requests retry unchanged; existing rows, private isolation and suffix secret guards preserved');
 assert.equal((await put(null,'mindex.music.fadeStop','true','0',id,'shared')).value,'true');
 console.log('PASS PostgreSQL: original JOURNAL_NOT_CONFIRMED reproduced; same pending request recovered after migration; creation key, cleanup, isolation, CAS and secret-key guards preserved');
 await db.exec('reset role');
 const quota=await fs.readFile(new URL('../migrations/2026-12-15-state-owner-usage.sql',import.meta.url),'utf8');
 const preserved=await read(token);
 await db.exec(`insert into mindex_state_private.entries(owner_hash,scope,key,value,request_id,request_digest)
 select mindex_state_private.owner(repeat('d',64),'device'),'device','mindex.fixture.'||i,
 case when i<=1246 then repeat(md5(i::text),430) end,gen_random_uuid(),'fixture'
 from generate_series(1,2573) i; analyze mindex_state_private.entries`);
 const measured=async()=>{
  const samples=[];
  for(let i=0;i<31;i++){
   const start=performance.now();
   await put('d'.repeat(64),'mindex.measure',String(i),String(i),crypto.randomUUID());
   if(i)samples.push(performance.now()-start);
  }
  await db.exec("delete from mindex_state_private.entries where key='mindex.measure'");
  return samples.sort((a,b)=>a-b)[15].toFixed(3);
 };
 const oldTime=await measured();
 await db.exec(quota);await db.exec(quota);
 console.log('Local 2573-row median ms',oldTime,await measured());
 assert.deepEqual(await read(token),preserved);
 const parity=async()=>assert.equal((await db.query(`select count(*)::int n from
 (select owner_hash,coalesce(sum(octet_length(value)),0) n from mindex_state_private.entries group by owner_hash) e
 full join mindex_state_private.owner_usage u using(owner_hash) where coalesce(e.n,0)<>coalesce(u.used_bytes,0)`)).rows[0].n,0);
 await parity();
 await db.exec('set role anon');
 const page=async(t,cursor=null)=>(await db.query('select public.mindex_state_read_page_v1($1,$2,$3) data',[t,'device',cursor])).rows[0].data;
 const firstPage=await page('d'.repeat(64));
 assert.equal(firstPage.total,2573);
 const allRows=await read('d'.repeat(64));
 let pages=0;
 const recovered=createServerState({scope:'device',token:'d'.repeat(64),rpc:async(name,args)=>{
  if(name==='mindex_state_read_v1')return {error:{code:'57014',message:'canceling statement due to statement timeout'}};
  assert.equal(name,'mindex_state_read_page_v1');
  pages++;
  return {data:await page(args.p_token,args.p_after)};
 }});
 await recovered.load();assert.ok(pages>1);
 assert.deepEqual(recovered.keys(),allRows.map(r=>r.key));
 for(const row of allRows)assert.equal(recovered.getItem(row.key),row.value);
 console.log('PASS PostgreSQL paged read matches all rows',allRows.length,'pages',pages);
 assert.ok(firstPage.rows.length<256&&firstPage.rows.length>0);
 const secondPage=await page('d'.repeat(64),firstPage.rows.at(-1).key);
 assert.equal(firstPage.version,secondPage.version);
 assert.deepEqual((await page(token)).rows,preserved);
 assert.deepEqual((await page(other)).rows,[]);
 await assert.rejects(db.query('select * from mindex_state_private.owner_usage'),/permission denied/);
 const quotaToken='e'.repeat(64),session='session:'+id;
 const big='a'.repeat(4194304);
 for(let i=0;i<8;i++)await put(quotaToken,'mindex.limit.'+i,big,'0',id,i===7?session:'device');
 await assert.rejects(put(quotaToken,'mindex.extra','x','0'),/STATE_NAMESPACE_FULL/);
 await put(quotaToken,'mindex.limit.0',null,'1',crypto.randomUUID());
 await put(quotaToken,'mindex.extra','한글','0');
 await put(quotaToken,'mindex.extra','한글','0');
 await assert.rejects(put(quotaToken,'mindex.limit.0',big,'2',crypto.randomUUID()),/STATE_NAMESPACE_FULL/);
 await db.exec('reset role');await parity();
 // Two different keys share one last free byte. Both cannot spend it.
 await put(quotaToken,'mindex.limit.0',big.slice(7),'2',crypto.randomUUID());
 const peer=await db.connect();
 await db.exec("begin");
 await put(quotaToken,'mindex.a','1','0');
 const blocked=assert.rejects(peer.query("select public.mindex_state_write_v1($1,'device','mindex.b','2','0',gen_random_uuid())",[quotaToken]),/STATE_NAMESPACE_FULL/);
 await db.exec("commit");await blocked;await parity();
 await db.exec("begin;truncate mindex_state_private.entries");
 await parity();await db.exec('rollback');await parity();
 console.log('PASS quota backfill, replay, private scope, UTF8, cross-session limit, tombstones and rollback');
}finally{await db.close()}
