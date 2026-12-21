import assert from 'node:assert/strict';
import vm from 'node:vm';
import {randomUUID,webcrypto} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {createServerState} from '../../mindex.server-state.mjs';
import {createWorshipAtomicClient} from '../../mindex.worship-atomic-client.mjs';

export async function checkRecoveryPair({db,load,scalar}){
 await db.exec('create schema extensions; create extension pgcrypto with schema extensions;');
 for(const file of ['2026-10-19-server-client-state','2026-10-21-state-journal-project-key',
   '2026-12-15-state-owner-usage','2026-12-21-worship-recovery-pair','2026-12-21-worship-snapshot-prepare','2026-12-22-worship-background-history',
   '2026-12-23-worship-compact-receipt','2026-12-24-worship-history-cleanup']){
  await db.exec(await load('../migrations/'+file+'.sql'));
 }
 const songs=[randomUUID(),randomUUID()];
 await db.query('insert into public.mindex_songs(id) values ($1),($2)',songs);
 const sql='select public.mindex_worship_prepare_v1($1,$2,$3,$4,$5,$6,$7,$8)';
 const token='e'.repeat(64), history='mindex.worshipRecoverySnapshots.v1';
 const args=[token,'mindex.atomic.pending.v1:'+randomUUID(),'pending','0',randomUUID(),'[]','0',randomUUID()];
 await db.exec('set role authenticated');
 const receipt=await scalar(sql,args);
 assert.deepEqual(await scalar(sql,args),receipt);
 await assert.rejects(scalar(sql,[token,'mindex.theme',...args.slice(2)]),/INVALID_WORSHIP_PREPARE/);
 await assert.rejects(scalar(sql,[...args.slice(0,2),'changed','1',randomUUID(),'[]','0',randomUUID()]),/STATE_REVISION_CONFLICT/);
 const read=t=>scalar("select public.mindex_state_read_v1($1,'device')",[t]);
 assert.equal((await read(token)).find(r=>r.key===args[1]).value,'pending');
 await db.exec('reset role; set role anon');
 assert.deepEqual(await read('c'.repeat(64)),[]);
 await assert.rejects(db.query('select * from mindex_state_private.entries'),/permission denied/);
 const triple='select public.mindex_worship_snapshot_prepare_v1($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)';
 const testId=randomUUID(),latestKey='mindex.worshipRecoverySnapshot.latest.v1.'+testId;
 const payload=[token,'mindex.atomic.pending.v1:'+testId,JSON.stringify({request:{serviceId:testId}}),
  '0',randomUUID(),'[]','0',randomUUID(),latestKey,JSON.stringify({serviceId:testId}),'0',randomUUID()];
 await assert.rejects(scalar(triple,payload),/STATE_REVISION_CONFLICT/);
 assert.ok(!(await read(token)).some(row=>[latestKey,payload[1]].includes(row.key)));
 payload[6]='1';
 const saved=await scalar(triple,payload);
 assert.deepEqual(await scalar(triple,payload),saved);
 assert.equal(saved.latest.value,payload[9]);
 assert.equal(saved.prepare.value,payload[2]);
 assert.equal(saved.history.revision,'2');
 await assert.rejects(scalar(triple,[...payload.slice(0,8),'mindex.theme',...payload.slice(9)]),/INVALID_WORSHIP_SNAPSHOT/);
 const conflict=[...payload.slice(0,4),randomUUID(),null,null,null,latestKey,
  JSON.stringify({serviceId:testId,edit:true}),'1',randomUUID()];
 await assert.rejects(scalar(triple,conflict),/STATE_REVISION_CONFLICT/);
 assert.equal((await read(token)).find(r=>r.key===latestKey).value,payload[9]);
 const finishArgs=[token,args[1],null,'1',randomUUID(),'[]','1',randomUUID()];
 await assert.rejects(scalar(sql,finishArgs),/STATE_REVISION_CONFLICT/);
 assert.equal((await read(token)).find(r=>r.key===args[1]).value,'pending');
 finishArgs[6]='2';
 const finished=await scalar(sql,finishArgs);
 assert.equal(finished.prepare.value,null);
 assert.deepEqual(await scalar(sql,finishArgs),finished);
 const transport=await load('../mindex.server-storage.js');
 const lag=Number(process.env.MINDEX_TEST_RTT_MS||0);
 const times=[[],[],[]],fullTimes=[[],[]],fullRequests=[[],[]];
 for(const mode of [0,1,2]){
  const paired=mode>0;
  const id=randomUUID(),section=randomUUID(),element=randomUUID();
  const calls=[];
  let dropPrepare=false,legacy=false,oldPair=false;
  let holdCleanup,unlockCleanup,loseCleanup=false;
  const cleanupIds=[];
  let hold,release,started=false,dropHistory=false;
  async function drain(){
   for(let i=0;i<500&&bridge.pending;i++)await delay(5);
   assert.equal(bridge.pending,false);
  }
  // Optional, disposable Postgres only. Materialize each volatile call once.
  let phase='';
  const rpc=async(name,a)=>{
   const measure=async(statement,params)=>{
    if(!phase||process.env.MINDEX_TEST_DB_TIMINGS!=='1')return scalar(statement,params);
    const sqlText=`with started as materialized (select clock_timestamp() as t),
     result as materialized (${statement} as payload, t from started)
     select payload, (1000*extract(epoch from clock_timestamp()-t))::float8 as ms from result`;
    const {rows:[row]}=await db.query(sqlText,params);
    console.log('DB_MS',phase,name,row.ms);
    return row.payload;
   };
   const finish=name==='mindex_worship_prepare_v1'&&a.p_pending_value===null;
   const writingHistory=finish||(name==='mindex_state_write_v1'&&a.p_key===history);
   if(hold&&writingHistory){started=true;await hold}
   calls.push(name);
   if(oldPair&&finish)return {error:{code:'P0001',message:'INVALID_WORSHIP_PREPARE'}};
   if(legacy&&name==='mindex_worship_snapshot_prepare_v1')return {error:{code:'PGRST202'}};
   if(lag)await delay(lag/2);
   let data;
   if(name==='mindex_state_read_v1')data=await measure('select public.mindex_state_read_v1($1,$2)',[a.p_token,a.p_scope]);
   else if(name==='get_worship_service_v1')data=await measure('select public.get_worship_service_v1($1)',[a.sid]);
   else if(name==='mindex_state_write_v1')data=await measure('select public.mindex_state_write_v1($1,$2,$3,$4,$5,$6)',
     [a.p_token,a.p_scope,a.p_key,a.p_value,a.p_revision,a.p_request_id]);
   else if(name==='mindex_worship_snapshot_prepare_v1')data=await measure(triple,
    [a.p_token,a.p_pending_key,a.p_pending_value,a.p_pending_revision,a.p_pending_id,a.p_history_value,a.p_history_revision,a.p_history_id,
     a.p_latest_key,a.p_latest_value,a.p_latest_revision,a.p_latest_id]);
   else if(name==='mindex_worship_prepare_v1')data=await measure(sql,[a.p_token,a.p_pending_key,a.p_pending_value,a.p_pending_revision,a.p_pending_id,a.p_history_value,a.p_history_revision,a.p_history_id]);
   else {
    assert.ok(['create_worship_service_v1','save_worship_service_v1'].includes(name));
    if(hold&&name==='save_worship_service_v1'){
     // A slow first mutation must retain the connection beyond the burst timer.
     await delay(Number(a.req.expectedRevision)===1?1200:15);
     assert.equal(started,false,'history upload raced the mutation');
    }
    data=await measure('select public.'+name+'($1)',[a.req]);
   }
   if(name==='mindex_worship_snapshot_prepare_v1'){
    if(holdPrepare){
     await delay(360);
     assert.equal(calls.filter(n=>n==='mindex_state_write_v1').length,1,'old history raced the next prepare');
    }
    clock+=prepareMs;
    assert.equal(a.p_history_revision,'receipt-v1');
    for(const row of [data.latest,data.prepare]){
     assert.ok(!Object.hasOwn(row,'value'));
     assert.match(row.sha256,/^[0-9a-f]{64}$/);
    }
   }
   if(lag)await delay(lag/2);
   if(finish||(name==='mindex_state_write_v1'&&a.p_value===null&&a.p_key.startsWith('mindex.atomic.pending.'))){
    cleanupIds.push(finish?a.p_pending_id:a.p_request_id);
    if(holdCleanup)await holdCleanup;
    else if(loseCleanup){loseCleanup=false;throw Error('LOST_CLEANUP_RECEIPT')}
   }
   if(dropHistory&&writingHistory){
    dropHistory=false;
    throw Error('LOST_HISTORY_RECEIPT');
   }
   if(dropPrepare&&name==='mindex_worship_snapshot_prepare_v1'){
    dropPrepare=false;
    throw Error('LOST_RECEIPT');
   }
   return {data};
  };
  const window={addEventListener(){}}, memory={getItem(){return null},setItem(){}};
  let clock=0,prepareMs=0,holdPrepare=false;
  const sandbox={window,document:{body:{append(){}},addEventListener(){},getElementById(){return null},
    createElement:()=>({append(){},setAttribute(){}})},
    stateFactory:opts=>createServerState({...opts,wakeHistory:paired?opts.wakeHistory:null}),
    crypto:webcrypto,localStorage:memory,sessionStorage:memory,setTimeout,clearTimeout,TextEncoder,Event,performance:{now:()=>clock,clearMeasures(){},measure(){}}};
  vm.runInNewContext(transport.replace(/await import\(`\.\/mindex\.server-state\.mjs[^\n]+\)/,'({createServerState:stateFactory})'),sandbox);
  const bridge=window.MINDEX_SERVER_STORAGE,namespace='https://fixtureproject.supabase.co';
  await bridge.initialize({rpc},namespace);
  const client=createWorshipAtomicClient({rpc,journal:bridge.journal,namespace});
  let baseline=await client.create({service:{id,service_type_id:'fixture',service_date:'2000-01-0'+(5+mode),title:'TEST'},
   rows:{sections:[{id:section,service_id:id,title:'praise'}],elements:[{id:element,section_id:section,element_type:'praise',song_id:songs[0]}]},
   document:{sourceText:'fixture'}});
  for(let i=0;i<14;i++){
   if(mode===2&&i>=2)phase='single';
   const row={...baseline.elements[0],song_id:songs[(i+1)%2]};
   const snapshot=JSON.stringify({schema:1,serviceId:id,capturedAt:String(i),reason:'before-element-patch',elements:[row],serviceDocument:{sourceText:'fixture '+i}});
   calls.length=0;
   const start=performance.now();
   let savingHistory;
   const key='mindex.worshipRecoverySnapshot.latest.v1.'+id;
   const save=async()=>{
    await bridge.setItem('local',key,snapshot);
    savingHistory=bridge.updateItem('local',history,v=>bridge.appendRecoveryHistory(v,snapshot),{appendHistory:true});
   };
   if(mode!==2)await save();
   if(mode===2&&i===1)dropHistory=true;
   if(mode===2&&!i)hold=new Promise(resolve=>{release=resolve;setTimeout(resolve,4000).unref()});
   baseline=await client.commit({serviceId:id,rows:{sections:[],elements:[row]},document:{sourceText:'fixture '+i}},
    mode===2?{key,value:snapshot,save}:undefined);
   const elapsed=performance.now()-start;
   if(hold){
    for(let n=0;n<100&&!started;n++)await delay(5);
    assert.equal(bridge.pending,true);
    assert.equal(client.pending(id),null);
    release();hold=null;
   }
   await savingHistory;
   if(mode===2&&i===1){
    assert.equal(client.pending(id),null);
    await bridge.retry();
    assert.equal(dropHistory,false);
    assert.equal(JSON.parse(bridge.getItem('local',history)).filter(r=>r.serviceId===id&&r.capturedAt==='1').length,1);
   }
   if(mode===2){await drain();assert.ok(started)}
   assert.equal(bridge.getItem('local',key),snapshot);
   assert.equal(calls.length,mode===0||(mode===2&&i===1)?5:mode===2?3:4,calls.join(','));
   if(mode===2)assert.equal(calls[0],'mindex_worship_snapshot_prepare_v1');
   assert.equal(calls.filter(name=>name==='save_worship_service_v1').length,1);
   assert.equal(baseline.elements[0].song_id,row.song_id);
   assert.equal(Number(baseline.revision),i+2);
   assert.equal(client.pending(id),null);
   assert.equal(JSON.parse(bridge.getItem('local',history)).at(-1).capturedAt,String(i));
   if(i>=2)times[mode].push(elapsed);
  }
  phase='';
  if(paired){
   const sid=randomUUID(),key='mindex.worshipRecoverySnapshot.latest.v1.'+sid;
   const sections=Array.from({length:6},(_,i)=>({id:randomUUID(),service_id:sid,sort_order:i,title:'Section '+i}));
   const elements=sections.flatMap((section,j)=>Array.from({length:4},(_,i)=>({
    id:randomUUID(),section_id:section.id,sort_order:i,element_type:'praise',song_id:songs[i%2],
    source_ref:{slotKey:'fixture.'+j+'.'+i},config:{label:'fixture'}
   })));
   let full=await client.create({service:{id:sid,service_type_id:'fixture',service_date:'2000-02-0'+mode,title:'Full'},
    rows:{sections,elements},document:{sourceText:'initial'}});
   for(let i=0;i<14;i++){
    calls.length=0;
    const start=performance.now();
    if(mode===2&&i>=2)phase='full';
    const title='Full '+i,document={sourceText:'full document '+i};
    const rows={sections:full.sections,elements:full.elements.map((row,index)=>({
     ...row,song_id:songs[(i+index+1)%2],config:{...row.config,label:'edit '+i}
    }))};
    const value=JSON.stringify({schema:1,serviceId:sid,capturedAt:String(i),reason:'before-full-save',
     service:{...full.service,title},...rows,serviceDocument:document});
    let historySave,confirmed=false;
    const save=async()=>{
     await bridge.setItem('local',key,value);
     historySave=bridge.updateItem('local',history,v=>bridge.appendRecoveryHistory(v,value),{appendHistory:true});
    };
    const largeArchive=(bridge.getItem('local',history)||'').length+value.length>=128*1024;
    if(mode===1)await save();
    full=await client.commit({serviceId:sid,rows,document,metadata:{title},deleteSectionIds:[],deleteElementIds:[]},
     mode===2?{key,value,save,assertCurrent(){confirmed=true}}:undefined);
    const elapsed=performance.now()-start;
    await historySave;
    if(mode===2)await drain();
    if(mode===2&&largeArchive){
     assert.deepEqual(calls,['mindex_worship_snapshot_prepare_v1','save_worship_service_v1',
      'mindex_state_write_v1','mindex_state_write_v1']);
    }else assert.equal(calls.length,mode===2?3:4,calls.join(','));
    assert.equal(confirmed,mode===2);
    assert.equal(full.service.title,title);
    assert.equal(full.sections.length,6);
    assert.equal(full.elements.length,24);
    assert.ok(full.elements.every(e=>e.config.label==='edit '+i));
    assert.equal(bridge.getItem('local',key),value);
    assert.equal(client.pending(sid),null);
    assert.equal(Number(full.revision),i+2);
    if(i>=2){fullTimes[mode-1].push(elapsed);fullRequests[mode-1].push(calls.length)}
   }
   phase='';
   assert.deepEqual(await scalar('select public.get_worship_service_v1($1)',[sid]),full);
  }
  if(mode===2){
   const key='mindex.worshipRecoverySnapshot.latest.v1.'+id;
   // Exercise the small-archive paired cleanup independently of the full fixture.
   const retained=JSON.parse(bridge.getItem('local',history));
   assert.equal(retained.at(-1).capturedAt,'13');
   await bridge.setItem('local',history,JSON.stringify(retained.slice(-1)));
   const value=JSON.stringify({schema:1,serviceId:id,capturedAt:'lost',reason:'before-element-patch',draft:'kept'});
   const input={serviceId:id,rows:{sections:[],elements:[{...baseline.elements[0],song_id:songs[1]}]},document:{sourceText:'lost'}};
   calls.length=0;
   dropPrepare=true;
   await assert.rejects(client.commit(input,{key,value,save:()=>assert.fail('unsafe fallback')}),/JOURNAL_NOT_CONFIRMED/);
   assert.equal(calls[0],'mindex_worship_snapshot_prepare_v1');
   assert.ok(!calls.includes('save_worship_service_v1'));
   assert.equal(bridge.pending,true);
   await bridge.retry();
   assert.equal(JSON.parse(bridge.getItem('local',history)).at(-1).capturedAt,'lost');
   assert.equal(bridge.getItem('local',key),value);
   assert.equal(bridge.pending,false);
   assert.equal(client.pending(id).request.document.sourceText,'lost');
   await assert.rejects(client.commit(input),/ATOMIC_RETRY_COMMITTED_RELOAD_REQUIRED/);
   assert.equal(calls.filter(n=>n==='save_worship_service_v1').length,1);
   assert.equal(client.pending(id),null);
   const after=await scalar('select public.get_worship_service_v1($1)',[id]);
   assert.equal(Number(after.revision),Number(baseline.revision)+1);
   assert.equal(after.elements[0].song_id,songs[1]);
   baseline=await client.read(id);
   const edit=n=>client.commit({...input,document:{sourceText:'new '+n}},
    {key,value:JSON.stringify({schema:1,serviceId:id,capturedAt:String(n),draft:n}),
     save:()=>assert.fail('unexpected fallback')});
   calls.length=0;
   cleanupIds.length=0;
   holdCleanup=new Promise(resolve=>{unlockCleanup=resolve;setTimeout(resolve,2000).unref()});
   const first=await edit(1);
   assert.equal(bridge.pending,true);
   assert.equal(client.pending(id),null);
   for(let n=0;n<200&&!cleanupIds.length;n++)await delay(5);
   const second=edit(2);
   await delay(10);
   assert.equal(calls.filter(n=>n==='mindex_worship_snapshot_prepare_v1').length,1);
   assert.equal(calls.filter(n=>n==='save_worship_service_v1').length,1);
   unlockCleanup();holdCleanup=null;
   loseCleanup=true;
   baseline=await second;
   assert.equal(Number(baseline.revision),Number(first.revision)+1);
   for(let i=0;i<500&&!client.pending(id);i++)await delay(5);
   assert.equal(client.pending(id).request.document.sourceText,'new 2');
   assert.equal(JSON.parse(bridge.getItem('local',key)).draft,2);
   const lostId=cleanupIds.at(-1);
   baseline=await edit(3);
   await drain();
   assert.equal(cleanupIds.at(-2),lostId);
   assert.equal(client.pending(id),null);
   assert.equal(calls.filter(n=>n==='save_worship_service_v1').length,3);
   assert.equal(Number(baseline.revision),Number(first.revision)+2);
   console.log('PASS delayed cleanup, immediate next save and lost cleanup receipt retry without resending worship');
   oldPair=true;
   calls.length=0;
   baseline=await edit(4);
   await drain();
   assert.deepEqual(calls,['mindex_worship_snapshot_prepare_v1','save_worship_service_v1',
    'mindex_worship_prepare_v1','mindex_state_write_v1','mindex_state_write_v1']);
   assert.equal(client.pending(id),null);
   assert.equal(JSON.parse(bridge.getItem('local',history)).at(-1).draft,4);
   oldPair=false;
   calls.length=0;
   const startRevision=Number(baseline.revision);
   baseline=await edit(5);
   baseline=await edit(6);
   started=false;
   hold=new Promise(resolve=>{release=resolve;setTimeout(resolve,3000).unref()});
   baseline=await edit(7);
   for(let n=0;n<300&&!started;n++)await delay(5);
   assert.ok(started);
   assert.equal(bridge.pending,true);
   assert.equal(client.pending(id),null);
   // An already-running archive must not block a fourth edit.
   hold=null; // only the previous history request remains suspended
   baseline=await edit(8);
   assert.equal(Number(baseline.revision),startRevision+4);
   assert.equal(bridge.pending,true);
   release();
   await drain();
   assert.deepEqual(JSON.parse(bridge.getItem('local',history)).slice(-4).map(r=>r.draft),[5,6,7,8]);
   assert.equal(calls.filter(n=>n==='save_worship_service_v1').length,4);
   assert.equal(calls.filter(n=>n==='mindex_worship_prepare_v1').length,1);
   assert.equal(client.pending(id),null);
   console.log('PASS rapid saves retain ordered snapshots and do not wait for a blocked archive');
   calls.length=0;
   baseline=await edit(9);
   baseline=await edit(10);
   dropHistory=true;
   baseline=await edit(11);
   for(let n=0;n<300&&dropHistory;n++)await delay(5);
   assert.equal(dropHistory,false);
   assert.equal(bridge.pending,true);
   assert.equal(client.pending(id),null);
   assert.equal(JSON.parse(bridge.getItem('local',key)).draft,11);
   await bridge.retry();
   await drain();
   assert.deepEqual(JSON.parse(bridge.getItem('local',history)).slice(-3).map(r=>r.draft),[9,10,11]);
   assert.equal(calls.filter(n=>n==='save_worship_service_v1').length,3);
   assert.equal(Number(baseline.revision),startRevision+7);
   console.log('PASS lost burst history receipt retries the archive without repeating a mutation');
   calls.length=0;
   prepareMs=180;
   baseline=await edit(111);
   prepareMs=0;
   await drain();
   assert.deepEqual(calls,['mindex_worship_snapshot_prepare_v1','save_worship_service_v1',
    'mindex_state_write_v1','mindex_state_write_v1']);
   assert.equal(client.pending(id),null);
   assert.equal(JSON.parse(bridge.getItem('local',history)).at(-1).draft,111);
   calls.length=0;
   baseline=await edit(112);
   await drain();
   assert.deepEqual(calls,['mindex_worship_snapshot_prepare_v1','save_worship_service_v1','mindex_worship_prepare_v1']);
   console.log('PASS slow prepare isolates archive for one save only');
   calls.length=0;
   prepareMs=180;
   baseline=await edit(113);
   holdPrepare=true;
   baseline=await edit(114);
   holdPrepare=false;
   prepareMs=0;
   await drain();
   assert.equal(client.pending(id),null);
   assert.equal(calls.filter(n=>n==='mindex_state_write_v1').length,3);
   assert.deepEqual(JSON.parse(bridge.getItem('local',history)).slice(-2).map(r=>r.draft),[113,114]);
   console.log('PASS pending burst waits through next prepare and retains both drafts');
   calls.length=0;
   const large=JSON.stringify({schema:1,serviceId:id,capturedAt:'large',draft:'X'.repeat(130*1024)});
   started=false;
   hold=new Promise(resolve=>{release=resolve;setTimeout(resolve,3000).unref()});
   baseline=await client.commit({...input,document:{sourceText:'large'}},
    {key,value:large,save:()=>assert.fail('unexpected fallback')});
   for(let n=0;n<300&&!started;n++)await delay(5);
   assert.ok(started);
   hold=null;
   assert.equal(client.pending(id),null);
   assert.equal(bridge.pending,true);
   assert.equal(bridge.getItem('local',key),large);
   assert.equal(calls.filter(n=>n==='mindex_state_write_v1').length,1);
   release();
   await drain();
   dropHistory=true;
   baseline=await edit(12);
   for(let n=0;n<300&&dropHistory;n++)await delay(5);
   assert.equal(dropHistory,false);
   assert.equal(client.pending(id),null);
   assert.equal(JSON.parse(bridge.getItem('local',key)).draft,12);
   await bridge.retry();
   await drain();
   const recent=JSON.parse(bridge.getItem('local',history)).slice(-2);
   assert.deepEqual(recent[0],JSON.parse(large));
   assert.equal(recent[1].draft,12);
   assert.equal(calls.filter(n=>n==='save_worship_service_v1').length,2);
   assert.equal(calls.filter(n=>n==='mindex_worship_prepare_v1').length,0);
   console.log('PASS large snapshot and large existing history clear independently and retry only history');
   legacy=true;
   for(let n=0;n<2;n++){
    const value=JSON.stringify({schema:1,serviceId:id,capturedAt:'legacy'+n,reason:'before-element-patch',draft:n});
    const save=async()=>{
     await bridge.setItem('local',key,value);
     void bridge.updateItem('local',history,v=>bridge.appendRecoveryHistory(v,value),{appendHistory:true});
    };
    calls.length=0;
    baseline=await client.commit({serviceId:id,rows:{sections:[],elements:[{...baseline.elements[0],song_id:songs[n]}]},
     document:{sourceText:'legacy '+n}},{key,value,save});
    await drain();
    assert.equal(calls.filter(name=>name==='mindex_worship_snapshot_prepare_v1').length,n===0?1:0);
    assert.equal(calls.filter(name=>name==='save_worship_service_v1').length,1);
    assert.equal(bridge.getItem('local',key),value);
    assert.equal(client.pending(id),null);
   }
  }
  assert.equal((await scalar('select public.get_worship_service_v1($1)',[id])).revision,baseline.revision);
 }
 console.log('PASS full service 6 sections 24 elements',JSON.stringify({lag,requests:fullRequests,medianMs:fullTimes.map(v=>{v.sort((a,b)=>a-b);return (v[5]+v[6])/2})}));
 console.log('PASS recovery pair, ACL, replay, rollback and real song swaps',JSON.stringify({lag,requests:[5,4,3],medianMs:times.map(v=>{v.sort((a,b)=>a-b);return (v[5]+v[6])/2})}));
 await db.exec('reset role');
}
