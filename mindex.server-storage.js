// Only connection identity is bootstrapped in browser storage. App values use RPC.
(() => {
 const shared=new Set(['mindex.worshipBackgroundRegistry','mindex.music.fadeStop']);
 const refreshing=new Set(),refreshWanted=new Set();
 const ephemeral=new Map(),queued=new Map(),failures=new Map(),writers=new Map();
 let connection=null,ready=false,timer=null,flushing=null,flushingBatch=null,stores=null,initializing=null,live=null,refreshTimer=null,localChannel=null;
 let recoveryTimer=null,recoveryAttempts=0,retrying=null;
 const recoveryDelays=[1000,4000,12000];
 const temporaryFailure=error=>/57014|PGRST003|timeout|timed out|statement timeout|failed to fetch|network|offline|fetch failed|connection.*(?:closed|reset)|AbortError/i.test([error?.code,error?.name,error?.message].filter(Boolean).join(' '));
 const category=id=>/mindex\.atomic\./.test(id)?'예배 저장 복구 정보':/mindex\.editor\.draft\./.test(id)?'편집 초안':/mindex\.bulletin\./.test(id)?'주보 초안·복구본':/mindex\.worshipRecovery/.test(id)?'예배 복구본':/mindex\.(?:ui\.|theme|music\.|presenter\.)/.test(id)?'화면·재생 설정':'앱 보관 정보';
 function recoverableIds(){
  const conflicts=new Set(Object.entries(stores||{}).flatMap(([name,store])=>store.conflictKeys().map(key=>name+':'+key)));
  return new Set([...failures].filter(([id,error])=>!conflicts.has(id)&&temporaryFailure(error)).map(([id])=>id));
 }
 function scheduleRecovery(){
  if(!failures.size){if(recoveryTimer!==null)clearTimeout(recoveryTimer);recoveryTimer=null;recoveryAttempts=0;return}
  if(!ready||recoveryTimer!==null||retrying||recoveryAttempts>=recoveryDelays.length||!recoverableIds().size)return;
  if(typeof navigator!=='undefined'&&navigator.onLine===false)return;
  if(document.hidden)return;
  const captured=connection;
  recoveryTimer=setTimeout(()=>{recoveryTimer=null;if(connection!==captured||document.hidden||window.navigator?.onLine===false)return;recoveryAttempts++;void retry({automatic:true}).catch(()=>{});},recoveryDelays[recoveryAttempts]);
 }
 const transient=key=>/^(mindex\.(?:bible\.|supabase\.static\.|serviceListView\.missingUntil$)|mindex\.monitor\.tab\.)/.test(key);
 const transport=key=>/^mindex\.presenter\.(?:state(?:\.navigation)?|signal)$/.test(key);
 const recoveryKey=key=>key.replace('mindex.presenter.state','mindex.presenter.recovery');
 const namespace=(scope,key)=>shared.has(key)?'shared':scope==='session'?'session':'device';
 const entryId=(scope,key)=>namespace(scope,key)+':'+key;
 const pending=()=>queued.size>0||failures.size>0||writers.size>0||Object.values(stores||{}).some(s=>s.pending);
 function status(){
  let node=document.getElementById('serverStorageStatus');
  // Routine background persistence is silent; failures still require action.
  if(!failures.size){if(node){node.hidden=true;node.textContent='';node._storageStatusSignature=null}return}
  if(!node){node=document.createElement('div');node.id='serverStorageStatus';node.setAttribute('role','status');(document.getElementById('systemFeedbackRegion')||document.body).append(node);}
  node.hidden=false;
  const conflict=Object.entries(stores||{}).flatMap(([name,store])=>store.conflictKeys().map(key=>({name,key})))[0];
  const kinds=[...new Set([...failures.keys()].map(category))].join(', ');
  const text=conflict?`${category(conflict.name+':'+conflict.key)}의 내용이 다른 창의 저장본과 다릅니다. 양쪽 내용을 확인해 주세요.`:`${kinds}: 서버에 보관하지 못한 내용이 있습니다. 현재 화면을 유지해 주세요.`;
  const signature=JSON.stringify([text,conflict?.name,conflict?.key]);
  // A background write must not replace the focused retry/review button.
  if(node._storageStatusSignature===signature)return;
  node._storageStatusSignature=signature;node.textContent=text;
  if(conflict){const button=document.createElement('button');button.type='button';button.className='btn secondary';button.textContent='충돌 확인';button.onclick=()=>void reviewConflict(conflict.name,conflict.key);node.append(button);return}
  if(failures.size){const button=document.createElement('button');button.type='button';button.className='btn secondary';button.textContent='다시 보관';button.onclick=()=>void retry();node.append(button)}
 }
 let reviewing=false;
 async function reviewConflict(name,key){
  if(reviewing)return;reviewing=true;
  const captured=connection,store=stores[name],id=name+':'+key,queuedBefore=queued.get(id);
  let dialog;
  try{
   await Promise.allSettled([...writers.values()]);
   const review=await store.reviewConflict(key);
   const localValue=queuedBefore?queuedBefore.value:review.local;
   const archiveKey='mindex.state.recovery.v1:'+crypto.randomUUID();
   const archiveValue=JSON.stringify({schema:1,key,...review,queued:localValue,savedAt:Date.now()});
   if(connection!==captured)return;
   dialog=document.createElement('dialog');dialog.className='server-conflict-review';
   dialog.setAttribute('aria-labelledby','serverConflictTitle');dialog.setAttribute('aria-describedby','serverConflictNote');
   let choosing=false;const previousFocus=document.activeElement;
   dialog.addEventListener('keydown',event=>event.stopPropagation());
   dialog.addEventListener('cancel',event=>{if(choosing)event.preventDefault()});
   const title=document.createElement('h2');title.id='serverConflictTitle';title.textContent='보관 중인 내용 확인';dialog.append(title);
   const note=document.createElement('p');note.id='serverConflictNote';
   const atomic=/^mindex\.atomic\./.test(key);
   note.textContent=atomic?'양쪽 요청을 보관한 뒤 서버 요청을 확인합니다. 편집 입력은 유지됩니다. 이후 예배 저장에서 이전 요청의 결과를 확인해 주세요.':'양쪽 내용을 별도로 보관한 뒤 사용할 저장본을 선택합니다. 편집창의 입력은 바뀌지 않습니다.';dialog.append(note);
   for(const [label,value] of [['이 창의 보관 요청',localValue],['서버 보관본',review.current]]){
    const field=document.createElement('label');field.textContent=label;
    const input=document.createElement('textarea');input.readOnly=true;input.value=value??'(비어 있음)';field.append(input);dialog.append(field);
   }
   const errorText=document.createElement('p');errorText.setAttribute('role','alert');dialog.append(errorText);
   const actions=document.createElement('div');actions.className='server-conflict-actions';dialog.append(actions);
   const add=(label,choice)=>{const button=document.createElement('button');button.className='btn secondary';button.type='button';button.textContent=label;actions.append(button);
    button.onclick=async()=>{
     if(choosing)return;
     if(choice===null){dialog.close();return}
     choosing=true;dialog.setAttribute('aria-busy','true');errorText.textContent='양쪽 내용을 보관하고 있습니다…';
     for(const b of actions.children)b.disabled=true;
     try{
      if(connection!==captured||writers.has(id)||queued.get(id)!==queuedBefore)throw Error('새 입력이 있어 다시 확인해 주세요.');
      await setItem('local',archiveKey,archiveValue);
      if(connection!==captured||writers.has(id)||queued.get(id)!==queuedBefore)throw Error('새 입력이 있어 현재 내용을 유지했습니다.');
      await store.resolveConflict(review,choice,localValue);
      if(queued.get(id)===queuedBefore)queued.delete(id);
      failures.delete(id);announce(name);status();dialog.close();
      window.dispatchEvent?.(new Event('mindex-server-state-settled'));
     }catch(error){errorText.textContent=error.message==='STATE_CONFLICT_CHANGED'?'다른 창에서 내용이 다시 바뀌었습니다. 취소 후 충돌 내용을 다시 확인해 주세요.':'보관을 완료하지 못했습니다. 현재 내용은 유지됩니다. 연결을 확인한 뒤 다시 시도해 주세요.';for(const b of actions.children)b.disabled=false}
     finally{choosing=false;dialog.setAttribute('aria-busy','false');}
    };
   };
   add('취소',null);add(atomic?'서버 요청 확인':'서버 보관본 유지','current');if(!atomic)add('이 창의 보관 요청 사용','local');
   dialog.addEventListener('close',()=>{dialog.remove();reviewing=false;if(previousFocus?.isConnected)previousFocus.focus()},{once:true});document.body.append(dialog);dialog.showModal();actions.firstElementChild.focus();
  }catch(error){if(dialog)dialog.remove();reviewing=false;failures.set(id,error);status()}
  finally{if(!dialog)reviewing=false}
 }
 function getItem(scope,key,fallback=null){
  if(transport(key))return ephemeral.get(key)??(ready&&key!=='mindex.presenter.signal'?stores.device.getItem(recoveryKey(key)):null)??fallback;
  if(transient(key))return ephemeral.get(key)??fallback;
  if(!ready)return fallback;
  return stores[namespace(scope,key)].getItem(key)??fallback;
 }
 function canSkipEmptyWrite(scope,key){
  if(!ready)return false;
  const name=namespace(scope,key),id=entryId(scope,key),store=stores[name];
  return !writers.has(id)&&!queued.has(id)&&!failures.has(id)&&!store.pendingKeys().includes(key)
   &&!refreshing.has(name)&&store.getItem(key)===null;
 }
 // Keep the newest contiguous suffix. A single oversized entry must reach
 // the existing write error path rather than silently becoming an empty list.
 function recentRecoveryJson(rows,serialize){
  const limit=4*1024*1024,parts=rows.slice(-12).map(serialize);
  // Three UTF-8 bytes per UTF-16 unit is a safe upper bound, even for pairs.
  if(parts.reduce((n,text)=>n+text.length*3+1,2)<=limit)return '['+parts.join(',')+']';
  const encoder=new TextEncoder();
  const capacity=Math.min(limit,3*Math.max(...parts.map(text=>text.length)));
  const scratch=new Uint8Array(capacity);
  let bytes=2,start=parts.length;
  for(let i=parts.length-1;i>=0;i--){
   const {read,written}=encoder.encodeInto(parts[i],scratch);
   bytes+=written+(i===parts.length-1?0:1);
   if(i<parts.length-1&&(read<parts[i].length||bytes>limit))break;
   start=i;
  }
  return '['+parts.slice(start).join(',')+']';
 }
 // Cache the last serialized array, row boundaries and service IDs. A different
 // confirmed value (replay, another tab or conflict merge) always reparses.
 let lastHistory=null;
 // Only generated capture times are volatile. Never discard a changed source,
 // row, nested timestamp, draft or recovery reason.
 function sameSaveSnapshot(previous,next){
  if(!previous||!next)return false;
  try{
   const a=JSON.parse(previous),b=JSON.parse(next);
   if(a?.schema!==1||!a.serviceId||!['before-full-save','before-element-patch'].includes(a.reason)
      ||a.reason!==b?.reason||!a.capturedAt||!b.capturedAt)return false;
   a.capturedAt=b.capturedAt;
   if(a.serviceDocument?.updatedAt&&b.serviceDocument?.updatedAt)a.serviceDocument.updatedAt=b.serviceDocument.updatedAt;
   return JSON.stringify(a)===JSON.stringify(b);
  }catch{return false}
 }
 function appendRecoveryHistory(current,snapshotJson){
  const incoming=JSON.parse(snapshotJson);
  if(!incoming?.serviceId)throw Error('INVALID_RECOVERY_SNAPSHOT');
  let parts,ids;
  if(lastHistory && current===lastHistory.json){
   ids=lastHistory.bounds.map(([, ,id])=>id);
   parts=lastHistory.bounds.map(([from,to])=>current.slice(from,to));
  }else{
   const rows=JSON.parse(current||'[]');
   if(!Array.isArray(rows))throw Error('INVALID_RECOVERY_HISTORY');
   const recent=rows.filter(row=>row&&row.serviceId).slice(-12);
   ids=recent.map(row=>row.serviceId);
   parts=recent.map(row=>JSON.stringify(row));
  }
  // Interleaved services must not hide the last save of this service.
  // Stop at its first match so an intentional A → B → A remains recoverable.
  const prior=ids.lastIndexOf(incoming.serviceId);
  if(prior!==-1&&sameSaveSnapshot(parts[prior],snapshotJson))return current;
  ids.push(incoming.serviceId);
  parts.push(snapshotJson);
  const json=recentRecoveryJson(parts,text=>text);
  let end=json.length-1;
  const bounds=[];
  for(let i=parts.length-1;i>=0 && end>1;i--){
   const start=end-parts[i].length;
   bounds.unshift([start,end,ids[i]]);end=start-1;
  }
  lastHistory=json.length<=4*1024*1024?{json,bounds}:null;
  return json;
 }
 function compactRecoveryHistory(rows){
  return recentRecoveryJson(rows.filter(row=>row&&typeof row==='object'&&row.serviceId),JSON.stringify);
 }
 // Recovery copies are not editable canonical documents. Keep both confirmed
 // sides before moving the latest pointer; drafts and atomic journals still require review.
 async function preserveRecoveryConflict(store,key,captured){
  const history=key==='mindex.worshipRecoverySnapshots.v1';
  if(!history&&!/^mindex\.worshipRecoverySnapshot\.latest\.v1\./.test(key)
    &&!/^mindex\.presenter\.recovery(?:\.navigation)?$/.test(key))return false;
  if(!store.conflictKeys().includes(key))return false;
  const review=await store.reviewConflict(key);
  if(review.local===null||review.current===null)return false;
  let next=review.local,archiveValues=[review.current,review.local];
  const encoder=new TextEncoder();
  if(history){
   let left,right;try{left=JSON.parse(review.current);right=JSON.parse(review.local)}catch{return false}
   if(!Array.isArray(left)||!Array.isArray(right))return false;
   const unique=new Map();
   for(const row of left.concat(right)){
    if(!row?.serviceId)return false;
    unique.set(JSON.stringify(row),String(row.capturedAt||''));
   }
   archiveValues=[...unique.keys()];
   const recent=[...unique].sort((a,b)=>a[1].localeCompare(b[1]));
   next=recentRecoveryJson(recent,entry=>entry[0]);
  }
  for(const value of new Set(archiveValues)){
   if(connection!==captured)throw Error('SERVER_STORAGE_PROJECT_CHANGED');
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
   // Store original bytes, not a quoted envelope that can exceed the 4 MiB limit.
   // A stable content key also reuses snapshots across retries/history merges.
   await setItem('local','mindex.state.recovery.v1:auto:'+key+':'+digest,value);
  }
  if(connection!==captured)throw Error('SERVER_STORAGE_PROJECT_CHANGED');
  await store.resolveConflict(review,'local',next);
  return true;
 }
 // Only adjacent appends to the same history tail may share a receipt.
 // A writer already building its payload (or replaying it) is immutable.
 let historyTail=null;
 function updateItem(scope,key,update,{appendHistory=false,detached=false,afterSave=null,pendingKey=null,burst=false}={}){
  if(!appendHistory||scope!=='local'||key!=='mindex.worshipRecoverySnapshots.v1')return setItem(scope,key,update);
  const id=entryId(scope,key);
  if(historyTail && writers.get(id)===historyTail.task && historyTail.updates.length<12){
   if(detached){
    historyTail.detached=true;
    historyTail.pendingKey=pendingKey;
    historyTail.burst ||= burst;
    historyTail.afterSave=afterSave;
    historyTail.schedule?.();
   }
   historyTail.updates.push(update);
   return historyTail.task;
  }
  // Register the writer immediately for unload protection, but give the
  // critical journal prepare a turn before serializing up to 4 MiB of history.
  const tail={updates:[update],detached,afterSave,pendingKey,burst};
  tail.task=setItem(scope,key,current=>{
   if(historyTail===tail)historyTail=null;
   return tail.updates.reduce((value,append)=>append(value),current);
  },tail);
  historyTail=tail;
  const release=()=>{if(historyTail===tail)historyTail=null};
  tail.task.then(release,release);
  return tail.task;
 }
 function setItem(scope,key,value,backgroundHistory=false){
  if(transient(key)){value===null?ephemeral.delete(key):ephemeral.set(key,String(value));return Promise.resolve(true);}
  if(!ready)return Promise.reject(Error('SERVER_STORAGE_NOT_READY'));
  const captured=connection,store=stores[namespace(scope,key)],id=entryId(scope,key);
  const latestRecovery=key.startsWith('mindex.worshipRecoverySnapshot.latest.v1.');
  const recoveryStart=latestRecovery?globalThis.performance?.now():undefined;
  // Serialize one key while allowing independent preferences/drafts to proceed.
  const previous=writers.get(id)||Promise.resolve();
  const task=previous.catch(()=>{}).then(async()=>{
   if(backgroundHistory)await new Promise(resolve=>{
    // An in-flight edit can defer the one-second flush but never the
    // four-second safety limit measured from this writer's original start.
    const tail=backgroundHistory;
    let idle,limit,done=false,waiting=false,due=false;
    tail.wake=()=>{done=true;clearTimeout(deadline);clearTimeout(limit);clearTimeout(idle);resolve()};
    const deadline=setTimeout(()=>{
     due=true;
     if(!waiting)tail.wake();
    },tail.afterSave?1000:0);
    if(tail.afterSave)limit=setTimeout(tail.wake,4000);
    tail.schedule=()=>{
     clearTimeout(idle);
     const receipt=tail.afterSave;
     waiting=!!receipt;
     receipt?.then(()=>{
      if(done||receipt!==tail.afterSave)return;
      waiting=false;
      if(due)tail.wake();
      else idle=setTimeout(tail.wake,tail.burst?300:0);
     });
    };
    tail.schedule();
   });
   if(connection!==captured)throw Error('SERVER_STORAGE_PROJECT_CHANGED');
   const before=store.revisionOf(key),replaying=store.pendingKeys().includes(key);
   if(replaying){
    try{await store.retry(key)}catch(error){if(!await preserveRecoveryConflict(store,key,captured))throw error;}
   }
   try{
    const current=store.getItem(key);
    // Replaying a lost prepare may just have restored an earlier journal.
    // Only the worship receipt path may retire it before the next edit.
    if(replaying&&key.startsWith('mindex.atomic.pending.')&&current&&value!==null&&value!==current){
     failures.delete(id);
     throw Error('PENDING_REQUEST_REQUIRES_RESOLUTION');
    }
    const next=typeof value==='function'?value(current):value;
    if(!latestRecovery||!sameSaveSnapshot(current,next))await store.setItem(key,next);
   }
   catch(error){if(!await preserveRecoveryConflict(store,key,captured))throw error;}
   failures.delete(id);
   if(replaying||before!==store.revisionOf(key))announce(namespace(scope,key));
   return true;
  }).catch(error=>{
   if(error.message!=='PENDING_REQUEST_REQUIRES_RESOLUTION')failures.set(id,error);
   throw error;
  }).finally(()=>{
   if(recoveryStart!==undefined)try{
    performance.clearMeasures('mindex.save.recovery');
    performance.measure('mindex.save.recovery',{start:recoveryStart});
   }catch{ /* Local diagnostics only. */ }
   if(writers.get(id)===task)writers.delete(id);status();scheduleRecovery();
   for(const scope of refreshWanted)if(!stores[scope].pending)void refreshScope(scope);
   window.dispatchEvent?.(new Event("mindex-server-state-settled"));
  });
  writers.set(id,task);status();return task;
 }
 function announce(scope){
  try{localChannel?.postMessage({scope})}catch{}
  if(scope==='shared'){try{void live?.send({type:'broadcast',event:'changed',payload:{}}).catch(()=>{})}catch{}}
 }
 let timerDelay=0;
 function schedule(){
  if(window.navigator?.onLine===false)return;
  const framePending=[...queued].some(([id,{key}])=>!failures.has(id)&&/^mindex\.presenter\.recovery(?:\.navigation)?$/.test(key));
  const delay=framePending?150:window.isPresenterOutputWindowOpen?.()?900:300;
  if(timer!==null){
   if(timerDelay<=delay)return;
   clearTimeout(timer);
  }
  timerDelay=delay;
  timer=setTimeout(()=>{
   timer=null;
   if(window.navigator?.onLine===false)return;
   // Never let an unrelated preferences change replay a denied or conflicted write.
   const fresh=new Set([...queued.keys()].filter(id=>!failures.has(id)));
   if(fresh.size)void flush(fresh,false);
  },delay);
 }
 function queue(scope,key,value){
  if(typeof key!=='string'||!key)return false;
  if(transport(key)){
   value===null?ephemeral.delete(key):ephemeral.set(key,String(value));
   if(ready&&key!=='mindex.presenter.signal')queue('local',recoveryKey(key),value);
   return true;
  }
  if(transient(key)){void setItem(scope,key,value);return true;}
  if(!ready)return false;
  const id=entryId(scope,key);
  if(queued.has(id)&&queued.get(id).value===value&&!failures.has(id))return true;
  queued.set(id,{scope,key,value});status();schedule();
  return true; // Dispatch acceptance only. Never use this as a save receipt.
 }
 function flush(allowedIds=null,waitForQueued=true){
  if(!allowedIds&&timer!==null){clearTimeout(timer);timer=null}
  if(flushing){
   if(!waitForQueued)return flushing;
   // An explicit flush includes the edits that arrived during the active batch.
   const followUp=new Set([...queued].filter(([id,entry])=>
    (!allowedIds||allowedIds.has(id))&&flushingBatch.get(id)!==entry).map(([id])=>id));
   return followUp.size ? flushing.then(()=>flush(followUp)) : flushing;
  }
  const batch=[...queued].filter(([id])=>!allowedIds||allowedIds.has(id));
  if(!batch.length)return Promise.resolve();
  flushingBatch=new Map(batch);
  flushing=(async()=>{
   for(const [id] of batch){
    // A later draft may have replaced the waiting value during another key's RPC.
    const entry=queued.get(id);
    if(!entry)continue;
    flushingBatch.set(id,entry);
    try{await setItem(entry.scope,entry.key,entry.value);if(queued.get(id)===entry)queued.delete(id)}catch{}
   }
  })().finally(()=>{
   const completed=flushingBatch;flushing=null;flushingBatch=null;status();
   // New edits get another pass. Unchanged failures use bounded recovery or
   // explicit retry/online, never an endless flush loop.
   if([...queued].some(([id,entry])=>!failures.has(id)&&completed.get(id)!==entry))schedule();
  });
  return flushing;
 }
 function retry({automatic=false}={}){
  if(retrying)return retrying;
  retrying=retryPending(automatic).finally(()=>{retrying=null;scheduleRecovery()});
  return retrying;
 }
 async function retryPending(automatic){
  const captured=connection;
  if(!ready)throw Error('SERVER_STORAGE_NOT_READY');
  if(flushing)await flushing;
  await Promise.allSettled([...writers.values()]);
  if(connection!==captured)throw Error('SERVER_STORAGE_PROJECT_CHANGED');
  const allowed=automatic?recoverableIds():null,failed=new Set();
  for(const [name,store] of Object.entries(stores))for(const key of store.pendingKeys()){
   const id=name+':'+key;
   if(allowed&&!allowed.has(id))continue;
   if(!store.pendingKeys().includes(key))continue;
   try{try{await store.retry(key)}catch(error){if(!await preserveRecoveryConflict(store,key,captured))throw error;}failures.delete(id);announce(name)}catch(error){failures.set(id,error);failed.add(id)}
  }
  // Do not replay a timed-out journal twice in one retry pass.
  const dispatch=new Set([...queued.keys()].filter(id=>(!allowed||allowed.has(id))&&!failed.has(id)));
  await flush(dispatch);status();
  window.dispatchEvent?.(new Event("mindex-server-state-settled"));
  return !pending();
 }
 async function refreshScope(scope){
  if(!ready)return;
  if(refreshing.has(scope)||stores[scope].pending){refreshWanted.add(scope);return}
  const captured=connection;
  refreshing.add(scope);refreshWanted.delete(scope);
  try{
   const changed=await stores[scope].load({incremental:scope==='device'});
   if(connection!==captured)return;
   if(changed)window.dispatchEvent?.(new Event('mindex-server-'+scope+'-updated'));
  }catch{}finally{
   refreshing.delete(scope);
   if(ready&&refreshWanted.has(scope)&&!stores[scope].pending)void refreshScope(scope);
  }
 }
 function initialize(client,project,{legacyProject,prepare}={}){
  if(connection?.client===client&&connection.project===project){
   if(ready)return Promise.resolve();
   if(initializing)return initializing;
  }
  if(pending())return Promise.reject(Error('SERVER_STORAGE_UNSAVED_CHANGES'));
  localChannel?.close();localChannel=null;
  if(live){void connection.client.removeChannel?.(live);live=null}
  if(refreshTimer){clearInterval(refreshTimer);refreshTimer=null}
  ready=false;stores=null;lastHistory=null;ephemeral.clear();connection={client,project};const captured=connection;
  initializing=(async()=>{
   const {createServerState}=await import(`./mindex.server-state.mjs?v=${encodeURIComponent(window.MINDEX_RELEASE||'server-state')}`);
   const identityKey='mindex.server.identity:'+project;
   let token=localStorage.getItem(identityKey);
   const newDevice=!/^[a-f0-9]{64}$/.test(token||'');
   if(newDevice){
    token=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
    localStorage.setItem(identityKey,token);
   }
   const sessionKey='mindex.server.session:'+project;
   let session=sessionStorage.getItem(sessionKey);
   const newSession=!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(session||'');
   if(newSession){
    session=crypto.randomUUID();sessionStorage.setItem(sessionKey,session);
   }
   const rpc=(name,args)=>client.rpc(name,args);
   const next=Object.fromEntries(['shared','device','session'].map(name=>[name,createServerState({rpc,token,wakeHistory,fresh:name==='device'?newDevice:name==='session'&&(newDevice||newSession),scope:name==='session'?'session:'+session:name})]));
   // Only private namespaces minted in this call can start empty.
   await Promise.all(Object.values(next).filter(s=>!s.ready).map(s=>s.load()));
   if(connection!==captured)throw Error('SERVER_STORAGE_PROJECT_CHANGED');
   let migrationSummary={confirmed:[],retained:[],archived:[]},removed=[];
   if(legacyProject){
    const {legacyStateDestination,migrateLegacyState,retireConfirmedLegacyState}=await import(`./mindex.legacy-state.mjs?v=${encodeURIComponent(window.MINDEX_RELEASE||'server-state')}`);
    const entries=[];
    for(const [scope,source] of [['local',localStorage],['session',sessionStorage]]){
     for(let i=0;i<source.length;i++){
      const key=source.key(i);
      if(legacyStateDestination(scope,key,project))entries.push({scope,key,value:source.getItem(key)});
     }
    }
    const migration=await migrateLegacyState({entries,project,legacyProject,stores:next,prepare});
    if(migration.failed.length){
     const reasons=[...new Set(migration.failed.map(entry=>/^[A-Z][A-Z0-9_]{2,80}$/.test(entry.reason)?entry.reason:'MIGRATION_FAILED'))];
     throw Error('LEGACY_STATE_MIGRATION_PENDING: '+reasons.join(', '));
    }
    migrationSummary=migration;
    if(connection!==captured)throw Error('SERVER_STORAGE_PROJECT_CHANGED');
    removed=retireConfirmedLegacyState(migration,scope=>scope==='session'?sessionStorage:localStorage);
   }
   if(connection!==captured)throw Error('SERVER_STORAGE_PROJECT_CHANGED');
   stores=next;ready=true;status();
   if(document.body.dataset){
    document.body.dataset.serverStateReady='true';
    document.body.dataset.serverStateMigrated=String(migrationSummary.confirmed.length);
    document.body.dataset.serverStateRetained=String(migrationSummary.retained.length);
    document.body.dataset.serverStateArchived=String(migrationSummary.archived.length);
    document.body.dataset.serverStateRetired=String(removed.length);
   }
   try{
    localChannel=new BroadcastChannel('mindex-server-state:'+project);
    localChannel.onmessage=event=>{
     if(['shared','device'].includes(event.data?.scope))void refreshScope(event.data.scope);
    };
   }catch{}
   window.dispatchEvent?.(new Event("mindex-server-storage-ready"));
   if(client.channel){
    try{live=client.channel('mindex-app-settings-v1').on('broadcast',{event:'changed'},()=>void refreshScope('shared')).subscribe()}catch{live=null}
    refreshTimer=setInterval(()=>{if(!document.hidden)void refreshScope('shared')},60000);
   }
  })().finally(()=>{if(connection===captured)initializing=null});
  return initializing;
 }
 // A large archive can hold the next edit behind an otherwise tiny
 // journal clear. Estimate before serialization without allocating a
 // second UTF-8 buffer. This threshold affects scheduling, never retention.
 function largeRecoveryAppend(current,next){
  return (current?.length||0)+next.length>=128*1024;
 }
 // Journal reads must fail closed: an unloaded mirror cannot mean "no retry".
 async function prepareJournal(key,value,snapshot,afterSave,joinedCleanup=false){
  if(!ready)throw Error('SERVER_STORAGE_NOT_READY');
  const captured=connection,store=stores.device,history='mindex.worshipRecoverySnapshots.v1';
  const ids=[snapshot.key,key].map(k=>entryId('local',k));
  if(!refreshing.has('device')&&!ids.some(id=>writers.has(id)||queued.has(id)||failures.has(id))
      &&!sameSaveSnapshot(store.getItem(snapshot.key),snapshot.value)){
   const batch=store.prepareSnapshot?.(snapshot,key,value);
   if(batch){
    // Reserve the same service's unsent burst before awaiting prepare.
    // Do not append its new snapshot until the preparation outcome is known.
    if(afterSave&&historyTail?.burst&&historyTail.pendingKey===key){
     historyTail.afterSave=afterSave;
     historyTail.schedule?.();
    }
    // Queue independently of the two critical receipts. Even a lost response
    // must leave the frozen copy recoverable. The writer serializes appends.
    // A slow prepare is an early signal to keep the next journal clear
    // small. Scope it to this receipt, never the following service or edit.
    const start=performance.now();
    const archive=()=>void updateItem('local',history,current=>appendRecoveryHistory(current,snapshot.value),
     {appendHistory:true,detached:true,afterSave,pendingKey:key,
      burst:joinedCleanup||performance.now()-start>=180||largeRecoveryAppend(store.getItem(history),snapshot.value)}).catch(()=>{});
    for(const id of ids)writers.set(id,batch);
    try{
     const saved=await batch;
     if(connection!==captured)throw Error('SERVER_STORAGE_PROJECT_CHANGED');
     if(saved){archive();announce('device');return true}
    }catch(error){
     if(connection===captured){archive();for(const id of ids)failures.set(id,error)}
     throw error;
    }finally{
     for(const id of ids)if(writers.get(id)===batch)writers.delete(id);
     try{performance.clearMeasures('mindex.save.recovery');performance.measure('mindex.save.recovery',{start})}catch{}
     status();scheduleRecovery();
     if(ready&&refreshWanted.has('device')&&!store.pending)void refreshScope('device');
     window.dispatchEvent?.(new Event('mindex-server-state-settled'));
    }
   }
  }
  await snapshot.save();
  if(connection!==captured)throw Error('SERVER_STORAGE_PROJECT_CHANGED');
  return setItem('local',key,value);
 }
 // setItem tracks cleanup in writers, exposes failures and protects unload.
 function wakeHistory(stage,key){
  if(stage==='cleanup')return historyTail?.pendingKey===key&&!historyTail.burst&&historyTail.confirmed?historyTail.wake:null;
  return historyTail?.detached?null:historyTail?.wake;
 }
 function removeConfirmed(key,requestId){
  return setItem('local',key,current=>{
   if(current && JSON.parse(current).request?.requestId!==requestId)throw Error('REQUEST_ID_MISMATCH');
   if(current&&historyTail?.pendingKey===key)historyTail.confirmed=true;
   return null;
  });
 }
 const journal={removeConfirmed,prepareJournal,getItem:key=>{if(!ready)throw Error('SERVER_STORAGE_NOT_READY');return getItem('local',key)},
  setItem:(key,value)=>setItem('local',key,value),removeItem:key=>setItem('local',key,null)};
 window.addEventListener('beforeunload',event=>{if(pending()){event.preventDefault();event.returnValue=''}});
 window.addEventListener('offline',()=>{if(timer!==null)clearTimeout(timer);timer=null});
 window.addEventListener('online',()=>{
  if(!ready)return;
  if(queued.size)schedule();
  if(failures.size)void retry({automatic:true}).catch(()=>{});
 });
 document.addEventListener?.('visibilitychange',()=>{if(!document.hidden)scheduleRecovery()});
 window.MINDEX_SERVER_STORAGE={initialize,compactRecoveryHistory,appendRecoveryHistory,keys:scope=>ready?stores[namespace(scope,'')].keys():[],getItem,canSkipEmptyWrite,setItem,updateItem,queue,flush,retry,journal,get ready(){return ready},get pending(){return pending()}};
})();
