import assert from 'node:assert/strict';
import {createServerState} from '../mindex.server-state.mjs';
let calls=0,fail=false,lose=false,invalid=false;const db=new Map();
let deltaError=null;
const rpc=async(name,args)=>{
 calls++;
 if(name==='mindex_state_read_v1')return {data:invalid?null:[...db.values()]};
 if(name==='mindex_state_read_delta_v1'){
  if(deltaError)return {error:deltaError};
  if(Object.keys(args.p_revisions).some(key=>!db.has(key)))return {error:Error('STALE_STATE_RESPONSE')};
  return {data:invalid?null:[...db.values()].filter(row=>args.p_revisions[row.key]!==row.revision)};
 }
 if(fail)return {error:Error('Offline')};
 const old=db.get(args.p_key);
 if(old?.requestId===args.p_request_id)return {data:old};
 if((old?.revision||'0')!==args.p_revision)return {error:Error('STATE_REVISION_CONFLICT')};
 const row={key:args.p_key,value:args.p_value,revision:String(BigInt(args.p_revision)+1n),requestId:args.p_request_id};db.set(row.key,row);
 if(lose){lose=false;throw Error('Response lost')};return {data:row};
};
const create=()=>createServerState({rpc,token:'fixture',scope:'device'});
const a=create();assert.throws(()=>a.getItem('mindex.draft'),/NOT_READY/);
await a.load();fail=true;await assert.rejects(a.setItem('mindex.draft','draft'),/Offline/);
assert.equal(a.getItem('mindex.draft'),null);assert.equal(a.pending,true);
await assert.rejects(a.setItem('mindex.draft','new'),/RETRY_REQUIRED/);
fail=false;await a.retry('mindex.draft');assert.equal(a.getItem('mindex.draft'),'draft');
lose=true;await assert.rejects(a.setItem('mindex.draft','second'),/Response lost/);
assert.equal(a.getItem('mindex.draft'),'draft');await a.retry('mindex.draft');assert.equal(a.getItem('mindex.draft'),'second');assert.equal(db.get('mindex.draft').revision,'2');
const b=create();await b.load();await a.setItem('mindex.draft','third');await assert.rejects(b.setItem('mindex.draft','stale'),/CONFLICT/);assert.equal(db.get('mindex.draft').value,'third');
await a.removeItem('mindex.draft');assert.equal(a.getItem('mindex.draft'),null);assert.equal(db.get('mindex.draft').revision,'4');
const n=calls;await a.removeItem('mindex.draft');assert.equal(calls,n);
invalid=true;await assert.rejects(a.load(),/INVALID_STATE_RESPONSE/);assert.equal(a.getItem('mindex.draft'),null);
console.log('PASS confirmed writes only, failure retention, durable replay identity, stale writer conflict, tombstone revision, no-op and malformed reads');

invalid=false;const confirmed=db.get('mindex.draft');
db.set('mindex.draft',{...confirmed,revision:'1'});
await assert.rejects(a.load(),/STALE_STATE_RESPONSE/);assert.equal(a.getItem('mindex.draft'),null);
db.set('mindex.draft',confirmed);await a.load();
console.log('PASS older server reads cannot roll back a confirmed mirror');

// A warm device mirror sees new keys, updates and tombstones. Reconnects with
// a fresh mirror fetch a full snapshot, while an older server remains usable.
const peer=create();await peer.load();
const refresh=()=>a.load({incremental:true});
await peer.setItem('mindex.delta.draft','preserved draft');
assert.equal(await refresh(),true);assert.equal(a.getItem('mindex.delta.draft'),'preserved draft');
assert.equal(await refresh(),false);
await peer.removeItem('mindex.delta.draft');
assert.equal(await refresh(),true);assert.equal(a.getItem('mindex.delta.draft'),null);
await a.setItem('mindex.delta.draft','after deletion');
assert.equal(db.get('mindex.delta.draft').revision,'3');
const reconnected=create();await reconnected.load();assert.equal(reconnected.getItem('mindex.delta.draft'),'after deletion');
const latest=db.get('mindex.delta.draft');db.delete('mindex.delta.draft');
await assert.rejects(refresh(),/STALE_STATE_RESPONSE/);assert.equal(a.getItem('mindex.delta.draft'),'after deletion');
db.set(latest.key,{...latest,revision:'2',value:null});
await assert.rejects(refresh(),/STALE_STATE_RESPONSE/);assert.equal(a.getItem('mindex.delta.draft'),'after deletion');
db.set(latest.key,latest);
deltaError=Error('offline');let readCalls=calls;
await assert.rejects(refresh(),/offline/);assert.equal(calls-readCalls,1);
deltaError={code:'PGRST202'};readCalls=calls;
assert.equal(await refresh(),false);assert.equal(calls-readCalls,2);
deltaError=null;
console.log('PASS device delta update, reconnect, tombstones, missing-row guard and older-server fallback');

// A write started during refresh must use the new confirmed revision.
let finishRead;let waiting=false;
const delayed=createServerState({token:'fixture',scope:'device',rpc:async(name,args)=>{
 if(name==='mindex_state_read_delta_v1'&&waiting)await new Promise(resolve=>finishRead=resolve);
 return rpc(name,args);
}});
await delayed.load();await a.setItem('mindex.draft','external');waiting=true;
const reading=delayed.load({incremental:true}),writing=delayed.setItem('mindex.draft','after refresh');
await new Promise(setImmediate);finishRead();await Promise.all([reading,writing]);
assert.equal(db.get('mindex.draft').value,'after refresh');
console.log('PASS refresh/write overlap uses the newly confirmed revision');

// Stale tombstone revisions are not conflicting content. Rebase only after
// the server explicitly rejects the CAS and confirms the original value.
const j1=create(),j2=create();await j1.load();await j2.load();
await j1.setItem('journal','old');await j1.removeItem('journal');
await j2.setItem('journal','new');assert.equal(db.get('journal').value,'new');
const j3=create();await j3.load();await j2.removeItem('journal');
await j3.removeItem('journal');assert.equal(j3.getItem('journal'),null);assert.equal(j3.pending,false);
const j4=create();await j4.load();await j3.setItem('journal','other request');
await assert.rejects(j4.setItem('journal','my request'),/CONFLICT/);
assert.equal(j4.pending,true);assert.equal(db.get('journal').value,'other request');
await assert.rejects(j4.retry('journal'),/CONFLICT/);
assert.equal(db.get('journal').value,'other request');
console.log('PASS stale tombstone recovery, identical cleanup, real journal conflict retention');

// Explicit conflicts expose only application values, never capability tokens.
const review=await j4.reviewConflict('journal');
assert.equal(review.local,'my request');assert.equal(review.current,'other request');assert.equal(review.p_token,undefined);
await j4.resolveConflict(review,'local');assert.equal(db.get('journal').value,'my request');assert.equal(j4.pending,false);
const c1=create(),c2=create();await c1.load();await c2.load();
await c1.setItem('mindex.atomic.pending.v2:x','other');
await assert.rejects(c2.setItem('mindex.atomic.pending.v2:x','mine'),/CONFLICT/);
const atomicReview=await c2.reviewConflict('mindex.atomic.pending.v2:x');
await assert.rejects(c2.resolveConflict(atomicReview,'local'),/ATOMIC_REQUEST/);
await c1.setItem('mindex.atomic.pending.v2:x','newer');
await assert.rejects(c2.resolveConflict(atomicReview,'current'),/CONFLICT_CHANGED/);
await c2.resolveConflict(await c2.reviewConflict('mindex.atomic.pending.v2:x'),'current');
assert.equal(c2.getItem('mindex.atomic.pending.v2:x'),'newer');assert.equal(c2.pending,false);
lose=true;await assert.rejects(c2.setItem('network','unknown'),/Response lost/);
await assert.rejects(c2.reviewConflict('network'),/NOT_CONFIRMED/);await c2.retry('network');
console.log('PASS explicit conflict choices, stale review guard, atomic request protection and unknown network identity');

{
 const timeout={code:'57014',message:'canceling statement due to statement timeout'};
 const seen=[];
 let changed=false,slow=false;
 const bridge=createServerState({scope:'device',token:'fixture',rpc:async(name,args)=>{
  if(name==='mindex_state_read_v1')return {error:timeout};
  if(name==='mindex_state_read_page_v1'){
   const key=args.p_after===null?'a':'b';
   return {data:{version:changed&&key==='b'?'changed':'initial',total:2,
    rows:[{key,revision:'1',requestId:key,value:changed?'bad':key}]}};
  }
  seen.push({...args});
  if(slow||seen.length===1)return {error:timeout};
  return {data:{key:args.p_key,value:args.p_value,requestId:args.p_request_id,revision:'1'}};
 }});
 await bridge.load();assert.equal(bridge.getItem('b'),'b');
 changed=true;await assert.rejects(bridge.load(),/STALE_STATE_RESPONSE/);
 assert.equal(bridge.getItem('a'),'a');
 await bridge.setItem('mindex.atomic.pending.v2:fixture','draft');
 assert.equal(seen.length,2);assert.deepEqual(seen[0],seen[1]);
 slow=true;
 await assert.rejects(bridge.setItem('mindex.worshipRecoverySnapshot.latest.v1.fixture','new'),e=>e.code==='57014');
 assert.equal(seen.length,4);assert.deepEqual(seen[2],seen[3]);assert.equal(bridge.pending,true);
 await assert.rejects(bridge.retry(seen[2].p_key),e=>e.code==='57014');assert.equal(seen.length,5);
 console.log('PASS paged timeout recovery, consistent snapshot, bounded critical write retry');
}

// A lost pair receipt must not trigger fresh writes or discard either draft.
for(const code of ['PGRST202','P0001','lost','invalid']){
 const journal='mindex.atomic.pending.v1:test',history='mindex.worshipRecoverySnapshots.v1';
 const sent=[];
 let seq=0;
 const client=createServerState({scope:'device',token:'test',wakeHistory:()=>()=>{},makeId:()=>String(++seq),
  rpc:async(name,q)=>{
   if(name==='mindex_state_read_v1')return {data:[]};
   sent.push(q);
   if(name==='mindex_worship_prepare_v1'){
    if(code==='lost')throw Error('lost');
    if(code==='invalid')return {data:{}};
    return {error:{code}};
   }
   assert.equal(name,'mindex_state_write_v1');
   return {data:{key:q.p_key,value:q.p_value,revision:String(Number(q.p_revision)+1),requestId:q.p_request_id}};
  }});
 await client.load();
 const save=v=>Promise.allSettled([client.setItem(journal,v),client.setItem(history,'['+v+']')]);
 const result=await save('1');
 const first=sent[0];
 assert.equal(first.p_pending_key,journal);
 if(code==='lost'||code==='invalid'){
  assert.ok(result.every(r=>r.status==='rejected'));
  assert.equal(sent.length,1);
  assert.deepEqual(client.pendingKeys(),[journal,history]);
  await Promise.all([client.retry(journal),client.retry(history)]);
 }else assert.ok(result.every(r=>r.status==='fulfilled'));
 assert.equal(sent.length,3);
 for(const [key,field] of [[journal,'pending'],[history,'history']]){
  const q=sent.find(s=>s.p_key===key);
  assert.equal(q.p_request_id,first['p_'+field+'_id']);
  assert.equal(q.p_revision,first['p_'+field+'_revision']);
  assert.equal(q.p_value,first['p_'+field+'_value']);
  assert.equal(client.getItem(key),q.p_value);
 }
 assert.equal(client.pending,false);
 if(code==='PGRST202'){
  await save('2');
  assert.equal(sent.length,5);
 }
}
console.log('PASS recovery pair fallback, uncertain writes and exact retries');

for(const reason of ['lost','malformed','badDigest','P0001','PGRST202','timeout']){
 const latest={key:'mindex.worshipRecoverySnapshot.latest.v1.s1',value:'snapshot'};
 const history='mindex.worshipRecoverySnapshots.v1',journal='mindex.atomic.pending.v1:s1';
 const calls=[];
 const store=createServerState({scope:'device',token:'device1',makeId:()=>crypto.randomUUID(),
  rpc:async(name,q)=>{
   if(name==='mindex_state_read_v1')return {data:[]};
   calls.push(q);
   if(name==='mindex_worship_snapshot_prepare_v1'){
    assert.deepEqual([q.p_history_value,q.p_history_revision,q.p_history_id],[null,'receipt-v1',null]);
    if(reason==='badDigest')return {data:{latest:{key:q.p_latest_key,requestId:q.p_latest_id,revision:'1',sha256:'0'.repeat(64)},prepare:{key:q.p_pending_key,requestId:q.p_pending_id,revision:'1',value:q.p_pending_value}}};
    if(reason==='lost')throw Error('network lost');
    if(reason==='malformed')return {data:{latest:{key:latest.key,value:latest.value,requestId:q.p_latest_id,revision:'1'}}};
    if(reason==='timeout')return {error:{code:'57014',message:'canceling statement due to statement timeout'}};
    return {error:{code:reason}};
   }
   assert.equal(name,'mindex_state_write_v1');
   return {data:{key:q.p_key,value:q.p_value,requestId:q.p_request_id,revision:'1'}};
  }});
 await store.load();
 const prepare=()=>store.prepareSnapshot(latest,journal,'request');
 const task=prepare();
 assert.equal(prepare(),null);
 await assert.rejects(store.setItem(latest.key,'new edit'),/STATE_WRITE_IN_PROGRESS/);
 if(reason==='lost'||reason==='malformed'||reason==='badDigest'){
  await assert.rejects(task,/network lost|INVALID_STATE_RECEIPT/);
  assert.deepEqual(store.pendingKeys(),[latest.key,journal]);
  assert.equal(store.getItem(latest.key),null);
  await assert.rejects(store.retry(journal),/STATE_RETRY_REQUIRED/);
  assert.equal(calls.length,1);
  const [batch]=calls;
  for(const [key,name] of [[latest.key,'latest'],[journal,'pending']]){
   await store.retry(key);
   const q=calls.at(-1);
   assert.equal(q.p_request_id,batch['p_'+name+'_id']);
   assert.equal(q.p_revision,batch['p_'+name+'_revision']);
   assert.equal(q.p_value,batch['p_'+name+'_value']);
  }
 }else{
  assert.equal(await task,false);
  if(reason==='PGRST202')assert.equal(prepare(),null);
 }
 assert.equal(store.pending,false);
}
console.log('PASS snapshot prepare, legacy fallback, partial receipt rejection and ordered exact recovery');
