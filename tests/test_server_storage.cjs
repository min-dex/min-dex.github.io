const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');
(async()=>{
 const {createServerState}=await import('../mindex.server-state.mjs');
 const migrationModule=await import('../mindex.legacy-state.mjs');
 const storage=()=>{
  const values=new Map();
  return {values,getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k),
   get length(){return values.size},key:i=>[...values.keys()][i]??null};
 };
 const localStorage=storage(),sessionStorage=storage(),nodes=new Map(),events=new Map(),timers=new Map();let clock=0;
 const window={addEventListener:(name,fn)=>events.set(name,fn)};
 const notices=[];
 const sandbox={BroadcastChannel:class{postMessage(value){notices.push(value)}close(){}},window,localStorage,sessionStorage,crypto:webcrypto,Uint8Array,TextEncoder,console,Event,stateFactory:createServerState,migrationModule,
  document:{addEventListener:(name,fn)=>events.set(name,fn),getElementById:id=>nodes.get(id),createElement:()=>({setAttribute(){},append(){}}),body:{append:node=>nodes.set(node.id,node)}},
  setTimeout:(fn,delay)=>{fn.delay=delay;timers.set(++clock,fn);return clock},clearTimeout:id=>timers.delete(id)};
 const source=fs.readFileSync(new URL('../mindex.server-storage.js',`file://${__filename}`),'utf8')
  .replace(/await import\(`\.\/mindex\.server-state\.mjs\?v=\$\{[^\n]+\}`\)/,'({createServerState:stateFactory})')
  .replace(/await import\(`\.\/mindex\.legacy-state\.mjs\?v=\$\{[^\n]+\}`\)/,'migrationModule');
 vm.runInNewContext(source,sandbox);
 const bridge=window.MINDEX_SERVER_STORAGE,db=new Map(),writes=[],reads=[];
 let release,block=false,fail=false,lose=false,failArchive=false;const faults=new Map();
 db.set('shared:mindex.ui.presenterThumbScale',{key:'mindex.ui.presenterThumbScale',value:'2',revision:'1',requestId:'old-shared-scale'});
 const client={rpc:async(name,args)=>{
  const scope=args.p_scope;
  if(name==='mindex_state_read_v1')reads.push(scope);
  if(name==='mindex_state_read_v1')return {data:[...db].filter(([k])=>k.startsWith(scope+':')).map(([,v])=>v)};
  if(name==='mindex_state_read_delta_v1')return {data:[...db].filter(([k,row])=>k.startsWith(scope+':')&&args.p_revisions[row.key]!==row.revision).map(([,v])=>v)};
  writes.push({...args});if(block){block=false;await new Promise(resolve=>release=resolve)}
  if(fail)throw Error('offline');
  if(failArchive&&args.p_key.startsWith('mindex.state.recovery.v1:'))throw Error('offline archive');
  if(faults.has(args.p_key))return {error:faults.get(args.p_key)};
  if(args.p_value!==null&&Buffer.byteLength(args.p_value)>4194304)return {error:Error('INVALID_STATE_VALUE')};
  const id=scope+':'+args.p_key,old=db.get(id);
  if(old?.requestId===args.p_request_id)return {data:old};
  if((old?.revision||'0')!==args.p_revision)return {error:Error('STATE_REVISION_CONFLICT')};
  const row={key:args.p_key,value:args.p_value,revision:String(BigInt(args.p_revision)+1n),requestId:args.p_request_id};
  db.set(id,row);if(lose){lose=false;throw Error('statement timeout after response lost')}return {data:row};
 }};
 assert.throws(()=>bridge.journal.getItem('mindex.atomic.pending.v1:s'),/NOT_READY/);
 assert.equal(bridge.queue('local','mindex.music.fadeStop','dark'),false);
 await Promise.all([bridge.initialize(client,'fixture'),bridge.initialize(client,'fixture')]);
 assert.deepEqual(reads.splice(0),['shared']);
 const originalSession=sessionStorage.getItem('mindex.server.session:fixture');
 sessionStorage.removeItem('mindex.server.session:fixture');
 await bridge.initialize({...client},'fixture');
 assert.deepEqual(reads.splice(0),['shared','device']);
 assert.notEqual(sessionStorage.getItem('mindex.server.session:fixture'),originalSession);
 await bridge.initialize(client,'fixture');
 assert.deepEqual(reads.splice(0),['shared','device','session:'+sessionStorage.getItem('mindex.server.session:fixture')]);
 assert.equal(localStorage.values.size,1);assert.equal(sessionStorage.values.size,1);
 block=true;
 const first=bridge.setItem('local','mindex.music.fadeStop','dark');
 const second=bridge.setItem('local','mindex.music.fadeStop','light');
 await new Promise(setImmediate);
 assert.equal(writes.length,1);assert.equal(bridge.getItem('local','mindex.music.fadeStop'),null);
 assert.equal(bridge.pending,true);
 assert.equal(nodes.get("serverStorageStatus")?.hidden ?? true,true);
 let pendingWarned=false;events.get("beforeunload")({preventDefault(){pendingWarned=true}});assert.equal(pendingWarned,true);
 await assert.rejects(bridge.initialize({},'another-project'),/UNSAVED_CHANGES/);
 release();await Promise.all([first,second]);assert.equal(bridge.getItem('local','mindex.music.fadeStop'),'light');
 assert.equal(notices.length,2);
 await bridge.setItem('local','mindex.music.fadeStop','light');
 assert.equal(notices.length,2);
 assert.equal(db.get('shared:mindex.music.fadeStop').revision,'2');assert.equal(bridge.pending,false);
 const snapshotKey='mindex.worshipRecoverySnapshot.latest.v1.concurrent';
 await bridge.setItem('local',snapshotKey,JSON.stringify({serviceId:'concurrent',capturedAt:'1'}));
 const other=createServerState({rpc:client.rpc,token:'fixture',scope:'device'});await other.load();
 const remoteSnapshot=JSON.stringify({serviceId:'concurrent',capturedAt:'2',content:'other window'});
 const localSnapshot=JSON.stringify({serviceId:'concurrent',capturedAt:'3',content:'this window'});
 await other.setItem(snapshotKey,remoteSnapshot);
 await bridge.setItem('local',snapshotKey,localSnapshot);
 assert.equal(db.get('device:'+snapshotKey).value,localSnapshot);
 const archives=[...db.values()].filter(row=>row.key.startsWith('mindex.state.recovery.v1:auto:'));
 assert.ok(archives.some(row=>row.key.includes(snapshotKey+':')&&row.value===remoteSnapshot));
 assert.ok(archives.some(row=>row.key.includes(snapshotKey+':')&&row.value===localSnapshot));
 assert.equal(bridge.pending,false,'Confirmed recovery archive must settle warning');
 const historyKey='mindex.worshipRecoverySnapshots.v1';
 await bridge.setItem('local',historyKey,'[]');await other.load();
 await other.setItem(historyKey,JSON.stringify([{serviceId:'a',capturedAt:'1'}]));
 await bridge.updateItem('local',historyKey,current=>JSON.stringify([...JSON.parse(current),{serviceId:'b',capturedAt:'2'}]));
 assert.deepEqual(JSON.parse(db.get('device:'+historyKey).value).map(row=>row.serviceId),['a','b']);
 await other.load();await other.setItem(snapshotKey,'remote after merge');
 failArchive=true;
 await assert.rejects(bridge.setItem('local',snapshotKey,'local after merge'),/offline archive/);
 assert.equal(db.get('device:'+snapshotKey).value,'remote after merge','Archive failure cannot overwrite remote recovery');
 failArchive=false;await bridge.retry();
 assert.equal(db.get('device:'+snapshotKey).value,'local after merge');
 assert.equal(bridge.pending,false,'Failed archive must replay rather than leave an orphan pending key');

 // Identical competing snapshots reuse their immutable archives.
 await other.load();await other.setItem(snapshotKey,remoteSnapshot);
 await bridge.setItem('local',snapshotKey,localSnapshot);
 const archiveCount=[...db.keys()].filter(key=>key.includes('mindex.state.recovery.v1:auto:')).length;
 await other.load();await other.setItem(snapshotKey,remoteSnapshot);
 await bridge.setItem('local',snapshotKey,localSnapshot);
 assert.equal([...db.keys()].filter(key=>key.includes('mindex.state.recovery.v1:auto:')).length,archiveCount);
 // Quoted originals below the server limit must not double in size when archived.
 const largeKey='mindex.worshipRecoverySnapshot.latest.v1.large';
 const largeRemote='"'.repeat(3*1024*1024),largeLocal='\\'.repeat(3*1024*1024);
 await bridge.setItem('local',largeKey,'base');await other.load();await other.setItem(largeKey,largeRemote);
 await bridge.setItem('local',largeKey,largeLocal);
 assert.equal(db.get('device:'+largeKey).value,largeLocal);
 assert.deepEqual([...db.values()].filter(r=>r.key.startsWith('mindex.state.recovery.v1:auto:'+largeKey+':')).map(r=>Buffer.byteLength(r.value)),[3*1024*1024,3*1024*1024]);
 assert.equal(bridge.pending,false);
 // Merge limits count UTF-8 bytes; individual archives retain trimmed history.
 const historyRows=Array.from({length:6},(_,i)=>({serviceId:'history-'+i,capturedAt:String(i),text:'가'.repeat(300000)}));
 const compact=bridge.compactRecoveryHistory;
 assert.equal(compact(historyRows),JSON.stringify(historyRows.slice(2)));
 const small=Array.from({length:14},(_,i)=>({serviceId:String(i),text:'"가😀'}));
 assert.equal(compact([...small,null,{}]),JSON.stringify(small.slice(-12)));
 const edge=[{serviceId:'first'},{serviceId:'last',text:'가😀'}];
 edge[1].text+='x'.repeat(4194304-Buffer.byteLength(JSON.stringify(edge)));
 assert.equal(compact(edge),JSON.stringify(edge));
 edge[1].text+='x';
 assert.equal(compact(edge),JSON.stringify(edge.slice(-1)));
 edge[1].text+='x'.repeat(50);
 assert.equal(compact(edge),JSON.stringify(edge.slice(-1)));
 assert.equal(compact([]),'[]');
 const leftHistory=JSON.stringify(historyRows.slice(0,3)),rightHistory=JSON.stringify(historyRows.slice(3));
 await other.load();await other.setItem(historyKey,leftHistory);
 await bridge.setItem('local',historyKey,rightHistory);
 assert.ok(Buffer.byteLength(db.get('device:'+historyKey).value)<=4194304);
 assert.deepEqual(JSON.parse(db.get('device:'+historyKey).value).map(r=>r.serviceId),['history-2','history-3','history-4','history-5']);
 for(const row of historyRows)assert.ok([...db.values()].some(r=>r.key.startsWith('mindex.state.recovery.v1:auto:'+historyKey+':')&&r.value===JSON.stringify(row)));
 const historyArchiveCount=[...db.keys()].filter(key=>key.includes('mindex.state.recovery.v1:auto:'+historyKey+':')).length;
 await other.load();await other.setItem(historyKey,leftHistory);
 await bridge.setItem('local',historyKey,rightHistory);
 assert.equal([...db.keys()].filter(key=>key.includes('mindex.state.recovery.v1:auto:'+historyKey+':')).length,historyArchiveCount);
 for(const key of ['mindex.editor.draft.v1:service:conflict','mindex.atomic.pending.v1:conflict']){
  await bridge.setItem('local',key,'base');await other.load();await other.setItem(key,'other edit');
  const count=[...db.keys()].filter(key=>key.startsWith('device:mindex.state.recovery.v1:')).length;
  await assert.rejects(bridge.setItem('local',key,'local edit'),/STATE_REVISION_CONFLICT/);
  assert.equal(db.get('device:'+key).value,'other edit');
  assert.equal([...db.keys()].filter(key=>key.startsWith('device:mindex.state.recovery.v1:')).length,count,'Canonical draft/journal conflicts cannot use automatic recovery reconciliation');
  await other.setItem(key,'local edit');await bridge.retry();
 }
 console.log('PASS simultaneous recovery snapshots archive both sides and merge history without editor overwrite');

 // Explicit flush before reload must include edits queued during the active write.
 timers.clear();block=true;bridge.queue('session','mindex.ui.module','praise');
 const flush=bridge.flush();await new Promise(setImmediate);
 // Fire the already scheduled timer while the first request is blocked.
 for(const [id,fn] of [...timers]){timers.delete(id);fn()}
 bridge.queue('session','mindex.ui.module','scripture');
 const beforeReload=bridge.flush();
 release();await Promise.all([flush,beforeReload]);
 assert.equal(bridge.getItem('session','mindex.ui.module'),'scripture');
 // Without an explicit flush, the background timer still sends a later edit.
 for(const [id,fn] of [...timers]){timers.delete(id);fn()}
 block=true;bridge.queue('session','mindex.ui.module','praise');
 const activeBatch=bridge.flush();await new Promise(setImmediate);
 for(const [id,fn] of [...timers]){timers.delete(id);fn()}
 bridge.queue('session','mindex.ui.module','service');
 release();await activeBatch;
 for(const [id,fn] of [...timers]){timers.delete(id);fn()}
 await bridge.flush();
 assert.equal(bridge.getItem('session','mindex.ui.module'),'service');
 fail=true;bridge.queue('session','mindex.draft','unsaved');await bridge.flush();
 assert.equal(bridge.pending,true);assert.equal(bridge.getItem('session','mindex.draft'),null);
 assert.equal(nodes.get('serverStorageStatus').hidden,false);
 assert.match(nodes.get('serverStorageStatus').textContent,/보관하지 못한/);
 let warned=false;events.get('beforeunload')({preventDefault(){warned=true}});assert.equal(warned,true);
 const failedRequest=writes.at(-1).p_request_id;
 fail=false;assert.equal(await bridge.retry(),true);
 assert.equal(nodes.get('serverStorageStatus').hidden,true);
 assert.equal(writes.findLast(w=>w.p_key==='mindex.draft').p_request_id,failedRequest);
 assert.equal(bridge.getItem('session','mindex.draft'),'unsaved');
 assert.equal(localStorage.values.size,1);assert.equal(sessionStorage.values.size,1);
 // Reproducible scripture data stays memory-only and never enters app-state RPC.
 const count=writes.length;await bridge.setItem('local','mindex.bible.chapter.v3.fixture','corpus');
 await bridge.setItem('local','mindex.supabase.static.v1.fixture','catalog');
 assert.equal(writes.length,count);
 // Mutations read the confirmed value after replay, so concurrent manifests keep both entries.
 fail=true;await assert.rejects(bridge.updateItem('local','mindex.manifest',()=>JSON.stringify({a:1})),/offline/);
 fail=false;await bridge.updateItem('local','mindex.manifest',value=>JSON.stringify({...JSON.parse(value),b:2}));
 assert.deepEqual(JSON.parse(bridge.getItem('local','mindex.manifest')),{a:1,b:2});
 await Promise.all(['c','d'].map(key=>bridge.updateItem('local','mindex.manifest',value=>JSON.stringify({...JSON.parse(value),[key]:3}))));
 assert.deepEqual(JSON.parse(bridge.getItem('local','mindex.manifest')),{a:1,b:2,c:3,d:3});
 // A timed-out draft automatically replays the same journal once the server recovers.
 timers.clear();fail=true;
 bridge.queue('local','mindex.editor.draft.v2:service:auto','preserved draft');await bridge.flush();
 const request=writes.at(-1).p_request_id;
 assert.match(nodes.get('serverStorageStatus').textContent,/편집 초안/);
 const fireRecovery=async()=>{const entry=[...timers].find(([,fn])=>fn.delay>=1000);assert.ok(entry,'missing bounded retry');timers.delete(entry[0]);entry[1]();await new Promise(setImmediate);await new Promise(setImmediate);};
 fail=false;await fireRecovery();
 assert.equal(bridge.getItem('local','mindex.editor.draft.v2:service:auto'),'preserved draft');
 assert.equal(writes.at(-1).p_request_id,request);assert.equal(bridge.pending,false);
 // Failure on the same key becomes visible again after a prior failure was cleared.
 fail=true;await assert.rejects(bridge.setItem('local','mindex.editor.draft.v2:service:auto','next draft'),/offline/);
 assert.match(nodes.get('serverStorageStatus').textContent,/편집 초안/);
 const attemptsBefore=writes.length;
 for(let i=0;i<3;i++)await fireRecovery();
 assert.equal(writes.length-attemptsBefore,3,'retry must not replay twice per pass');
 assert.equal([...timers.values()].filter(fn=>fn.delay>=1000).length,0,'automatic retries must stop');
 assert.equal(bridge.pending,true);fail=false;await bridge.retry();
 assert.equal(bridge.getItem('local','mindex.editor.draft.v2:service:auto'),'next draft');
 // A lost acknowledgement reuses its request ID instead of applying a second write.
 timers.clear();lose=true;
 await assert.rejects(bridge.setItem('local','mindex.editor.draft.v2:service:lost','kept'),/timeout/);
 const lostRequest=writes.at(-1).p_request_id;await fireRecovery();
 assert.equal(writes.at(-1).p_request_id,lostRequest);
 assert.equal(db.get('device:mindex.editor.draft.v2:service:lost').revision,'1');
 assert.equal(bridge.getItem('local','mindex.editor.draft.v2:service:lost'),'kept');
 // View scale is private to this device/browser profile; stale shared values never seed it.
 assert.equal(bridge.getItem('local','mindex.ui.presenterThumbScale'),null);
 await bridge.setItem('local','mindex.ui.presenterThumbScale','1.5');
 assert.equal(writes.at(-1).p_scope,'device');
 assert.equal(bridge.getItem('local','mindex.ui.presenterThumbScale'),'1.5');
 assert.equal(db.get('shared:mindex.ui.presenterThumbScale').value,'2');
 assert.equal(db.get('device:mindex.ui.presenterThumbScale').value,'1.5');
 // Startup retires only values verified on the server, leaving unrelated site data alone.
 const recoveryKey='mindex.worshipRecoverySnapshot.latest.v1.fixture';
 localStorage.setItem(recoveryKey,'old browser recovery');
 localStorage.setItem('another-app.draft','keep');
 fail=true;
 await assert.rejects(bridge.initialize({...client},'fixture',{legacyProject:'fixture'}),/LEGACY_STATE_MIGRATION_PENDING/);
 assert.equal(localStorage.getItem(recoveryKey),'old browser recovery');
 fail=false;
 await bridge.initialize({...client},'fixture',{legacyProject:'fixture'});
 assert.equal(localStorage.getItem(recoveryKey),null);
 assert.equal(bridge.getItem('local',recoveryKey),'old browser recovery');
 assert.equal(localStorage.getItem('another-app.draft'),'keep');
 const snap=(time,value)=>JSON.stringify({schema:1,serviceId:'fixture',reason:'before-full-save',capturedAt:time,serviceDocument:{updatedAt:time,sourceText:value}});
 await bridge.setItem('local',recoveryKey,snap('one','draft'));
 const priorCount=writes.length;
 await bridge.setItem('local',recoveryKey,snap('two','draft'));
 assert.equal(writes.length,priorCount);
 const originalHistory=bridge.appendRecoveryHistory(null,snap('one','draft'));
 const interleaved=bridge.appendRecoveryHistory(originalHistory,snap('two','other').replace('fixture','service2'));
 assert.equal(bridge.appendRecoveryHistory(interleaved,snap('three','draft')),interleaved);
 const edited=bridge.appendRecoveryHistory(interleaved,snap('four','edit'));
 assert.equal(JSON.parse(bridge.appendRecoveryHistory(edited,snap('five','draft'))).length,4);
 const fullHistory=JSON.stringify([JSON.parse(snap('one','draft')),...Array.from({length:11},(_,i)=>({serviceId:'other'+i}))]);
 assert.equal(bridge.appendRecoveryHistory(fullHistory,snap('later','draft')),fullHistory);
 assert.equal(JSON.parse(bridge.appendRecoveryHistory(fullHistory,snap('later','different'))).length,12);
 assert.equal(bridge.appendRecoveryHistory(originalHistory,snap('two','draft')),originalHistory);
 await bridge.setItem('local',recoveryKey,snap('two','edited'));
 assert.equal(writes.length,priorCount+1);
 assert.equal(JSON.parse(bridge.appendRecoveryHistory(originalHistory,snap('two','edited'))).length,2);
 let rolling=null;
 const snapshots=[];
 for(const row of [...small,...historyRows,...small]){
  snapshots.push(row);
  rolling=bridge.appendRecoveryHistory(rolling,JSON.stringify(row));
  assert.equal(rolling,compact(snapshots));
 }
 assert.equal(bridge.appendRecoveryHistory('[{"serviceId":"remote"}]','{"serviceId":"new"}'),'[{"serviceId":"remote"},{"serviceId":"new"}]');
 assert.throws(()=>bridge.appendRecoveryHistory('broken','{"serviceId":"new"}'));
 {
  // Only adjacent unsent history appends share a CAS. Keep A -> B -> A.
  const append=s=>bridge.updateItem('local',historyKey,v=>bridge.appendRecoveryHistory(v,s),{appendHistory:true});
  const releaseHistory=async()=>{
   await new Promise(setImmediate);
   for(const [id,fn] of [...timers])if(fn.delay===0){timers.delete(id);fn()}
   await new Promise(setImmediate);
  };
  const historyWrites=()=>writes.filter(r=>r.p_key===historyKey);
  const count=historyWrites().length;
  const batch=[append(snap('1','A')),append(snap('2','B')),append(snap('3','A'))];
  assert.equal(bridge.pending,true);
  assert.equal(batch[0],batch[2]);
  await releaseHistory();await Promise.all(batch);
  assert.equal(historyWrites().length,count+1);
  const contents=()=>JSON.parse(bridge.getItem('local',historyKey)).filter(r=>r.serviceId==='fixture').map(r=>r.serviceDocument.sourceText);
  assert.deepEqual(contents().slice(-3),['A','B','A']);
  block=true;
  const firstBatch=append(snap('4','C'));await releaseHistory();
  const follow=append(snap('5','D'));
  assert.notEqual(follow,firstBatch);
  assert.equal(follow,append(snap('6','E')));
  release();await firstBatch;await releaseHistory();await follow;
  assert.deepEqual(contents().slice(-3),['C','D','E']);
  lose=true;
  const lostBatch=append(snap('7','F'));append(snap('8','G'));
  const rejected=assert.rejects(lostBatch);
  await releaseHistory();await rejected;
  const priorRequest=historyWrites().at(-1);
  const retryBatch=append(snap('9','H'));
  await releaseHistory();await retryBatch;
  assert.deepEqual(historyWrites().at(-2),priorRequest);
  assert.deepEqual(contents().slice(-3),['F','G','H']);
  assert.equal(bridge.pending,false);
  // An intervening non-append writer must fence independent batches.
  const early=append(snap('10','I'));
  let atBarrier;
  const barrier=bridge.updateItem('local',historyKey,current=>{
   atBarrier=JSON.parse(current).at(-1).serviceDocument.sourceText;return current;
  });
  const late=append(snap('11','J'));
  assert.notEqual(early,late);
  await releaseHistory();await early;await barrier;await releaseHistory();await late;
  assert.equal(atBarrier,'I');
  assert.deepEqual(contents().slice(-2),['I','J']);
  const prior=historyWrites().length;
  const stalledArchive=bridge.updateItem('local',historyKey,v=>bridge.appendRecoveryHistory(v,snap('12','K')),
   {appendHistory:true,detached:true,afterSave:new Promise(()=>{})});
  await new Promise(setImmediate);
  const fire=ms=>{
   const event=[...timers].find(([,fn])=>fn.delay===ms);
   assert.ok(event);timers.delete(event[0]);event[1]();
  };
  fire(1000);
  await new Promise(setImmediate);
  assert.equal(historyWrites().length,prior);
  assert.equal(bridge.pending,true);
  fire(4000);
  await stalledArchive;
  assert.equal(historyWrites().length,prior+1);
  assert.equal(contents().at(-1),'K');
  let complete;
  const burst=afterSave=>({appendHistory:true,detached:true,burst:true,afterSave});
  const queued=bridge.updateItem('local',historyKey,v=>bridge.appendRecoveryHistory(v,snap('13','L')),burst(Promise.resolve()));
  await new Promise(setImmediate);
  const next=bridge.updateItem('local',historyKey,v=>bridge.appendRecoveryHistory(v,snap('14','M')),
   burst(new Promise(resolve=>{complete=resolve})));
  assert.equal(queued,next);
  fire(1000);
  await new Promise(setImmediate);
  assert.equal(historyWrites().length,prior+1);
  complete();
  await queued;
  assert.equal(historyWrites().length,prior+2);
  assert.deepEqual(contents().slice(-2),['L','M']);
 }
 // While A is blocked, B must send only its most recent queued draft.
 for(const [id,fn] of [...timers]){timers.delete(id);fn()}
 const baseCount=writes.length;
 block=true;
 bridge.queue('local','first','1');bridge.queue('local','later','old');
 const stalled=bridge.flush();await new Promise(setImmediate);
 for(let i=0;i<20;i++)bridge.queue('local','later',String(i));
 release();await stalled;await bridge.flush();
 assert.deepEqual(writes.slice(baseCount).map(w=>w.p_value),['1','19']);
 for(const [id,fn] of [...timers]){timers.delete(id);fn()}
 sandbox.document.hidden=true;fail=true;
 await assert.rejects(bridge.setItem('local','hidden-retry','keep'),/offline/);
 assert.equal(timers.size,0);
 fail=false;sandbox.document.hidden=false;events.get('visibilitychange')();await fireRecovery();
 assert.equal(bridge.getItem('local','hidden-retry'),'keep');
 window.navigator={onLine:false};window.isPresenterOutputWindowOpen=()=>true;
 bridge.queue('local','offline','latest');assert.equal(timers.size,0);
 window.navigator.onLine=true;events.get('online')();
 assert.equal([...timers.values()][0].delay,900);
 for(const [id,fn] of [...timers]){timers.delete(id);fn()}
 await bridge.flush();assert.equal(bridge.getItem('local','offline'),'latest');
 bridge.queue('local','pref','queued');
 assert.equal([...timers.values()][0].delay,900);
 bridge.queue('local','mindex.presenter.state.navigation','first');
 const frameTimer=[...timers.keys()][0];
 bridge.queue('local','mindex.presenter.state.navigation','last');
 assert.deepEqual([...timers.keys()],[frameTimer]);
 assert.equal(timers.get(frameTimer).delay,150);
 await bridge.flush();
 assert.equal(bridge.getItem('local','mindex.presenter.recovery.navigation'),'last');
 // Permission failures and confirmed content conflicts never enter automatic retry.
 timers.clear();faults.set('mindex.private.denied',{code:'42501',message:'permission denied'});
 await assert.rejects(bridge.setItem('local','mindex.private.denied','retained'));
 faults.set('mindex.private.conflict',{message:'STATE_REVISION_CONFLICT'});
 await assert.rejects(bridge.setItem('local','mindex.private.conflict','retained'));
 assert.equal([...timers.values()].filter(fn=>fn.delay>=1000).length,0);
 assert.equal(bridge.pending,true);
 const rejected=writes.length;
 events.get('online')();await new Promise(setImmediate);
 assert.equal(writes.length,rejected);
 console.log('PASS server bridge confirmed mirror, serialized writes, project-change guard, in-flight queue edits, offline retry identity, unload warning and memory-only corpus cache');
})().catch(error=>{console.error(error);process.exitCode=1});
