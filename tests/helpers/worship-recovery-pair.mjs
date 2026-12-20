import assert from 'node:assert/strict';
import vm from 'node:vm';
import {randomUUID,webcrypto} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {createServerState} from '../../mindex.server-state.mjs';
import {createWorshipAtomicClient} from '../../mindex.worship-atomic-client.mjs';

export async function checkRecoveryPair({db,load,scalar}){
 await db.exec('create schema extensions; create extension pgcrypto with schema extensions;');
 for(const file of ['2026-10-19-server-client-state','2026-10-21-state-journal-project-key',
   '2026-12-15-state-owner-usage','2026-12-21-worship-recovery-pair']){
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
 const transport=await load('../mindex.server-storage.js');
 const lag=Number(process.env.MINDEX_TEST_RTT_MS||0);
 const times=[[],[]];
 for(const paired of [false,true]){
  const id=randomUUID(),section=randomUUID(),element=randomUUID();
  const calls=[];
  const rpc=async(name,a)=>{
   calls.push(name);
   if(lag)await delay(lag/2);
   let data;
   if(name==='mindex_state_read_v1')data=await scalar('select public.mindex_state_read_v1($1,$2)',[a.p_token,a.p_scope]);
   else if(name==='mindex_state_write_v1')data=await scalar('select public.mindex_state_write_v1($1,$2,$3,$4,$5,$6)',
     [a.p_token,a.p_scope,a.p_key,a.p_value,a.p_revision,a.p_request_id]);
   else if(name==='mindex_worship_prepare_v1')data=await scalar(sql,[a.p_token,a.p_pending_key,a.p_pending_value,a.p_pending_revision,a.p_pending_id,a.p_history_value,a.p_history_revision,a.p_history_id]);
   else {
    assert.ok(['create_worship_service_v1','save_worship_service_v1'].includes(name));
    data=await scalar('select public.'+name+'($1)',[a.req]);
   }
   if(lag)await delay(lag/2);
   return {data};
  };
  const window={addEventListener(){}}, memory={getItem(){return null},setItem(){}};
  const sandbox={window,document:{body:{},addEventListener(){},getElementById(){return null}},
    stateFactory:opts=>createServerState({...opts,wakeHistory:paired?opts.wakeHistory:null}),
    crypto:webcrypto,localStorage:memory,sessionStorage:memory,setTimeout,clearTimeout,TextEncoder,Event,performance};
  vm.runInNewContext(transport.replace(/await import\(`\.\/mindex\.server-state\.mjs[^\n]+\)/,'({createServerState:stateFactory})'),sandbox);
  const bridge=window.MINDEX_SERVER_STORAGE,namespace='https://fixtureproject.supabase.co';
  await bridge.initialize({rpc},namespace);
  const client=createWorshipAtomicClient({rpc,journal:bridge.journal,namespace});
  let baseline=await client.create({service:{id,service_type_id:'fixture',service_date:paired?'2000-01-06':'2000-01-05',title:'TEST'},
   rows:{sections:[{id:section,service_id:id,title:'praise'}],elements:[{id:element,section_id:section,element_type:'praise',song_id:songs[0]}]},
   document:{sourceText:'fixture'}});
  for(let i=0;i<14;i++){
   const row={...baseline.elements[0],song_id:songs[(i+1)%2]};
   const snapshot=JSON.stringify({schema:1,serviceId:id,capturedAt:String(i),reason:'before-element-patch',elements:[row],serviceDocument:{sourceText:'fixture '+i}});
   calls.length=0;
   const start=performance.now();
   await bridge.setItem('local','mindex.worshipRecoverySnapshot.latest.v1.'+id,snapshot);
   const savingHistory=bridge.updateItem('local',history,v=>bridge.appendRecoveryHistory(v,snapshot),{appendHistory:true});
   baseline=await client.commit({serviceId:id,rows:{sections:[],elements:[row]},document:{sourceText:'fixture '+i}});
   const elapsed=performance.now()-start;
   await savingHistory;
   assert.equal(calls.length,paired?4:5,calls.join(','));
   assert.equal(calls.filter(name=>name==='save_worship_service_v1').length,1);
   assert.equal(baseline.elements[0].song_id,row.song_id);
   assert.equal(Number(baseline.revision),i+2);
   assert.equal(client.pending(id),null);
   assert.equal(JSON.parse(bridge.getItem('local',history)).at(-1).capturedAt,String(i));
   if(i>=2)times[Number(paired)].push(elapsed);
  }
  assert.equal((await scalar('select public.get_worship_service_v1($1)',[id])).revision,baseline.revision);
 }
 console.log('PASS recovery pair, ACL, replay, rollback and real song swaps',JSON.stringify({lag,requests:[5,4],medianMs:times.map(v=>{v.sort((a,b)=>a-b);return (v[5]+v[6])/2})}));
 await db.exec('reset role');
}
