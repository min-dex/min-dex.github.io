// Server-confirmed persistence. Memory is a read mirror, never durable fallback.
export function createServerState({rpc,token,scope,wakeHistory,fresh=false,makeId=()=>crypto.randomUUID()}) {
 const rows=new Map(),uncertain=new Map(),running=new Map(),conflicts=new Map();let loaded=fresh&&(scope==='device'||scope.startsWith('session:')),loading=false,loadBarrier=null;
 const validate=row=>row&&typeof row.key==='string'&&(row.value===null||typeof row.value==='string')
  &&/^[1-9][0-9]*$/.test(row.revision)&&typeof row.requestId==='string';
 const readArgs={p_token:token,p_scope:scope};
 function readRows({data,error}){
  if(error)throw error;
  if(!Array.isArray(data)||data.some(r=>!validate(r))||new Set(data.map(r=>r.key)).size!==data.length)throw Error('INVALID_STATE_RESPONSE');
  return new Map(data.map(row=>[row.key,row]));
 }
 const statementTimeout=error=>error?.code==='57014'&&/canceling statement due to statement timeout/i.test(error.message||'');
 async function readAfterTimeout(error){
  const incoming=new Map();
  let version,total,after=null;
  do{
   const page=await rpc('mindex_state_read_page_v1',{...readArgs,p_after:after});
   if(page.error)throw page.error.code==='PGRST202'?error:page.error;
   const data=page.data;
   if(!data?.version||!Number.isSafeInteger(data.total)||data.total<0)throw Error('INVALID_STATE_RESPONSE');
   if(after!==null&&(data.version!==version||data.total!==total))throw Error('STALE_STATE_RESPONSE');
   ({version,total}=data);
   const batch=readRows({data:data.rows});
   if(!batch.size&&total)throw Error('INVALID_STATE_RESPONSE');
   for(const [key,row] of batch){
    if(incoming.has(key))throw Error('INVALID_STATE_RESPONSE');
    incoming.set(key,row);after=key;
   }
   if(incoming.size>total)throw Error('INVALID_STATE_RESPONSE');
  }while(incoming.size<total);
  return {incoming,delta:false};
 }
 async function conflictRow(key){
  const {incoming,delta}=await readSnapshot(true);
  return incoming.get(key)??(delta?rows.get(key):undefined);
 }
 async function readSnapshot(incremental){
  if(incremental&&loaded&&scope==='device'){
   const revisions=Object.fromEntries([...rows].map(([key,row])=>[key,row.revision]));
   const result=await rpc('mindex_state_read_delta_v1',{...readArgs,p_revisions:revisions});
   // Older servers and a schema cache reload can temporarily lack the new RPC.
   if(statementTimeout(result.error))return readAfterTimeout(result.error);
   if(result.error?.code!=='PGRST202')return {incoming:readRows(result),delta:true};
  }
  const result=await rpc('mindex_state_read_v1',readArgs);
  if(statementTimeout(result.error))return readAfterTimeout(result.error);
  return {incoming:readRows(result),delta:false};
 }
 async function load({incremental=false}={}){
  if(loading||running.size||uncertain.size)throw Error('STATE_PENDING');
  loading=true;
  let release;loadBarrier=new Promise(resolve=>{release=resolve});
  try{
   const {incoming,delta}=await readSnapshot(incremental);
   for(const [key,previous] of rows){
    const next=incoming.get(key);
    if((!next&&!delta)||(next&&BigInt(next.revision)<BigInt(previous.revision)))throw Error('STALE_STATE_RESPONSE');
   }
   const changed=[...incoming].some(([key,row])=>rows.get(key)?.value!==row.value);
   if(!delta)rows.clear();
   for(const [key,row] of incoming)rows.set(key,{...row});
   loaded=true;
   return changed;
  }finally{loading=false;release();loadBarrier=null}
 }
 function getItem(key){if(!loaded)throw Error('STATE_NOT_READY');return rows.get(key)?.value??null;}
 // Only fresh requests may rendezvous. Retries retain their individual IDs,
 // CAS revisions and payloads even if the pair committed but its response was lost.
 let waiting=null,pairSupported=true;
 const single=req=>rpc('mindex_state_write_v1',req);
 async function writePair(p,h){
  const {data,error}=await rpc('mindex_worship_prepare_v1',{
   p_token:token,p_pending_key:p.p_key,p_pending_value:p.p_value,
   p_pending_revision:p.p_revision,p_pending_id:p.p_request_id,
   p_history_value:h.p_value,p_history_revision:h.p_revision,p_history_id:h.p_request_id
  });
  // A missing RPC or explicit application exception proves neither write
  // committed. Isolate their outcomes, particularly background history CAS.
  if(error?.code==='PGRST202')pairSupported=false;
  if(error?.code==='PGRST202'||error?.code==='P0001')return null;
  if(error)return {prepare:{error},history:{error}};
  return {prepare:{data:data?.prepare},history:{data:data?.history}};
 }
 async function freshWrite(stage,request){
  if(scope!=='device'||!pairSupported)return single(request);
  if(stage==='history'&&waiting&&request.p_value!==null){
   const slot=waiting;waiting=null;
   clearTimeout(slot.timer);
   const pair=writePair(slot.request,request);
   slot.resolve(pair);
   return (await pair)?.history??single(request);
  }
  if((stage!=='prepare'&&stage!=='cleanup')||waiting)return single(request);
  const wake=wakeHistory?.(stage,request.p_key);
  if(!wake)return single(request);
  // Never wait on a blocked history writer. Its already queued turn gets
  // one opportunity to join before the regular journal write proceeds.
  const pair=await new Promise(resolve=>{
   const slot={request,resolve};
   waiting=slot;wake();
   slot.timer=setTimeout(()=>{if(waiting===slot)waiting=null;resolve(null)},0);
  });
  return pair?.prepare??single(request);
 }
 // Reserve only the draft and pending request until both are confirmed.
 let snapshotSupported=true;
 const requiresLatest=new WeakMap();
 function matches(row,q){
  return validate(row)&&row.key===q.p_key&&row.value===q.p_value
   &&row.requestId===q.p_request_id&&BigInt(row.revision)===BigInt(q.p_revision)+1n;
 }
 function prepareSnapshot(latest,key,value){
  const entries=[['latest',latest.key,latest.value],['pending',key,value]];
  if(!snapshotSupported||scope!=='device'||!loaded||loading||
     entries.some(([,k,v])=>running.has(k)||uncertain.has(k)||v===rows.get(k)?.value))return null;
  const args={p_token:token,p_pending_key:key,p_latest_key:latest.key,
   p_history_value:null,p_history_revision:globalThis.crypto?.subtle ? 'receipt-v1' : null,p_history_id:null};
  const requests=entries.map(([name,k,v])=>{
   const q={...readArgs,p_key:k,p_value:v,p_revision:rows.get(k)?.revision||'0',p_request_id:makeId()};
   args['p_'+name+'_id']=q.p_request_id;
   args['p_'+name+'_revision']=q.p_revision;
   args['p_'+name+'_value']=v;
   return q;
  });
  const task=Promise.resolve().then(async()=>{
   for(const q of requests)uncertain.set(q.p_key,q);
   requiresLatest.set(requests[1],requests[0]);
   const {data,error}=await rpc('mindex_worship_snapshot_prepare_v1',args);
   if(error?.code==='PGRST202')snapshotSupported=false;
   // Only a definite rollback allows a return to ordered legacy writes.
   if(error?.code==='PGRST202'||error?.code==='P0001'||statementTimeout(error)){
    for(const q of requests)uncertain.delete(q.p_key);
    return false;
   }
   if(error)throw error;
   // Only hydrate the exact frozen strings when the server confirms their
   // UTF-8 digests. A malformed or partial receipt stays pending for replay.
   const receipts=await Promise.all([data?.latest,data?.prepare].map(async(row,i)=>{
    if(!row||Object.hasOwn(row,'value')||!args.p_history_revision)return row;
    const original=requests[i].p_value;
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(original));
    const hash=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
    if(row.sha256!==hash)throw Error('INVALID_STATE_RECEIPT');
    return {key:row.key,requestId:row.requestId,revision:row.revision,value:original};
   }));
   if(!requests.every((q,i)=>matches(receipts[i],q)))throw Error('INVALID_STATE_RECEIPT');
   for(const row of receipts){rows.set(row.key,{...row});uncertain.delete(row.key)}
   return true;
  }).finally(()=>{for(const q of requests)running.delete(q.p_key)});
  for(const q of requests)running.set(q.p_key,task);
  return task;
 }
 async function transmit(key, reconcile=true, fresh=false){
  const request=uncertain.get(key);if(!request)throw Error('NO_STATE_REQUEST');
  const stage=key.startsWith('mindex.atomic.pending.')?(request.p_value===null?'cleanup':'prepare')
   :key.startsWith('mindex.worshipRecoverySnapshot.latest.v1.')?'recovery':key==='mindex.worshipRecoverySnapshots.v1'?'history':'';
  const send=async()=>{
   const dependency=requiresLatest.get(request);
   if(dependency&&uncertain.has(dependency.p_key))throw Error('STATE_RETRY_REQUIRED');
   const start=globalThis.performance?.now();
   const result=await (fresh?freshWrite(stage,request):single(request));
   if(stage&&statementTimeout(result.error)){
    try{
     const name='mindex.save.timeout.'+stage;
     performance.clearMeasures(name);performance.measure(name,{start});
    }catch{ /* No service, request or payload data in diagnostics. */ }
   }
   return result;
  };
  let result=await send();
  // Only a confirmed rollback of a fresh critical write can be retried here.
  if(stage&&statementTimeout(result.error)&&fresh&&stage!=='history'){
   await new Promise(resolve=>setTimeout(resolve,250+Math.floor(Math.random()*250)));
   if(uncertain.get(key)!==request)throw Error('STATE_RETRY_REQUIRED');
   fresh=false;
   result=await send();
  }
  const {data,error}=result;
  if(error){
   // A newer revision can contain the very same value (e.g. a cleared journal).
   // Reconcile only an explicitly rejected CAS, never an uncertain network write.
   if(error.message==='STATE_REVISION_CONFLICT')conflicts.set(key,request.p_request_id);
   if(reconcile&&error.message==='STATE_REVISION_CONFLICT'){
    const row=await conflictRow(key),previous=rows.get(key);
    if(!row||(previous&&BigInt(row.revision)<BigInt(previous.revision)))throw error;
    if(row.value===request.p_value){rows.set(key,{...row});uncertain.delete(key);conflicts.delete(key);return true;}
    if(row.value===(previous?.value??null)){
     rows.set(key,{...row});
     uncertain.set(key,{...request,p_revision:row.revision,p_request_id:makeId()});
     return transmit(key,false);
    }
   }
   throw error;
  }
  if(!matches(data,request))throw Error('INVALID_STATE_RECEIPT');
  rows.set(key,{...data});uncertain.delete(key);conflicts.delete(key);return true;
 }
 function exclusive(key,task){
  if(running.has(key))return Promise.reject(Error('STATE_WRITE_IN_PROGRESS'));
  const promise=Promise.resolve().then(task).finally(()=>running.delete(key));running.set(key,promise);return promise;
 }
 function setItem(key,value){if(typeof key!=='string'||!key)return Promise.reject(Error('INVALID_STATE_KEY'));return exclusive(key,async()=>{
  if(loadBarrier)await loadBarrier;
  if(!loaded)throw Error('STATE_NOT_READY');
  if(uncertain.has(key))throw Error('STATE_RETRY_REQUIRED');
  const next=value===null?null:String(value),previous=rows.get(key);
  if(previous&&previous.value===next)return true;
  uncertain.set(key,{p_token:token,p_scope:scope,p_key:key,p_value:next,p_revision:previous?.revision||'0',p_request_id:makeId()});
  return transmit(key,true,true);
 });}
 async function reviewConflict(key){
  const request=uncertain.get(key);
  if(!request||conflicts.get(key)!==request.p_request_id)throw Error('STATE_CONFLICT_NOT_CONFIRMED');
  const row=await conflictRow(key),previous=rows.get(key);
  if(!row||(previous&&BigInt(row.revision)<BigInt(previous.revision)))throw Error('STALE_STATE_RESPONSE');
  return {key,requestId:request.p_request_id,local:request.p_value,current:row.value,revision:row.revision};
 }
 function resolveConflict(review,choice,localValue=review.local){return exclusive(review.key,async()=>{
  if(!['current','local'].includes(choice)||(localValue!==null&&typeof localValue!=='string'))throw Error('INVALID_STATE_CHOICE');
  // Atomic requests must first be resolved through the worship receipt path.
  if(/^mindex\.atomic\./.test(review.key)&&choice!=='current')throw Error('ATOMIC_REQUEST_REQUIRES_REVIEW');
  const latest=await reviewConflict(review.key);
  if(JSON.stringify(latest)!==JSON.stringify(review))throw Error('STATE_CONFLICT_CHANGED');
  const request=uncertain.get(review.key);
  rows.set(review.key,{key:review.key,value:review.current,revision:review.revision,requestId:''});
  if(choice==='current'){uncertain.delete(review.key);conflicts.delete(review.key);return true;}
  uncertain.set(review.key,{...request,p_value:localValue,p_revision:review.revision,p_request_id:makeId()});
  conflicts.delete(review.key);
  return transmit(review.key);
 });}
 return {load,getItem,prepareSnapshot,revisionOf:key=>rows.get(key)?.revision,setItem,reviewConflict,resolveConflict,conflictKeys:()=>[...conflicts.keys()],removeItem:key=>setItem(key,null),retry:key=>exclusive(key,()=>transmit(key)),
  get ready(){return loaded},get pending(){return running.size>0||uncertain.size>0},
  keys:()=>[...rows.keys()],pendingKeys:()=>[...uncertain.keys()]};
}
