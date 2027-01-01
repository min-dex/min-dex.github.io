// Isolated binding only. Exercise the same gateway and journal, including a lost response.
import assert from 'node:assert/strict';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {api} from './api.mjs';
import gateway from './device-access.mjs';

export async function prepareLatency(db){
 for(const fast of [false,true]){
  const token=randomBytes(32).toString('hex'),sid=randomUUID();
  let calls=0;
  const APP={
   prepare(sql){
    const query=db.prepare(sql);
    return {bind(...values){
     const bound=query.bind(...values);
     return new Proxy(bound,{get(target,prop){
      if(['first','all','run'].includes(prop))return (...args)=>{calls++;return target[prop](...args)};
      const v=Reflect.get(target,prop);
      return typeof v==='function'?v.bind(target):v;
     }});
    }};
   },
   batch(batch){calls++;return db.batch(batch)}
  };
  const API=api({APP,ROLLBACK_CAPTURE:'1'});
  if(!fast)delete API.prepareStateStatus;
  const origin='https://fixture.invalid';
  const send=async p=>{
   calls=0;
   const r=await gateway.fetch(new Request(origin+'/rest/v1/rpc/mindex_worship_snapshot_prepare_v1',{
    method:'POST',headers:{origin,'x-mindex-write':'1','x-mindex-device':token,'content-type':'application/json'},body:JSON.stringify(p)
   }),{API,APP_ORIGIN:origin});
   const body=await r.json();
   return {status:r.status,body,calls};
  };
  const request=n=>({p_token:token,p_history_revision:'receipt-v1',
   p_pending_id:randomUUID(),p_pending_key:'mindex.atomic.pending.v2:'+sid,p_pending_revision:String(n),
   p_pending_value:JSON.stringify({request:{serviceId:sid}}),
   p_latest_id:randomUUID(),p_latest_key:'mindex.worshipRecoverySnapshot.latest.v1.'+sid,p_latest_revision:String(n),
   p_latest_value:JSON.stringify({serviceId:sid,edit:n})});
  const first=await send(request(0));
  assert.equal(first.status,200,first.body.message);
  const q=request(1),warm=await send(q),retry=await send(q);
  assert.equal(warm.status,200);
  assert.deepEqual(retry.body,warm.body);
  assert.equal(warm.body.latest.revision,'2');
  assert.equal(warm.body.prepare.revision,'2');
  assert.equal(first.calls,fast?3:8);
  assert.equal(warm.calls,fast?2:4);
  assert.equal(retry.calls,1);
  assert.equal((await send({...q,p_latest_value:JSON.stringify({serviceId:sid})})).body.message,'REQUEST_ID_REUSED');
  assert.equal((await send({...request(2),p_latest_revision:'1'})).body.message,'REVISION_CONFLICT');
  const next=await send(request(2));
  assert.equal(next.body.prepare.revision,'3');
  assert.equal(next.body.latest.revision,'3');
  const imported=request(0),entry='mindex.atomic.pending.v2:'+randomUUID();
  const owner=createHash('sha256').update(token).digest('hex');
  const raw=Buffer.from(JSON.stringify({owner_hash:owner,scope:'device',key:entry,revision:5,value:null,request_id:randomUUID()}));
  await db.prepare("INSERT INTO imported_state VALUES(?,'device',?,5,?,?)")
   .bind(owner,entry,createHash('sha256').update(raw).digest('hex'),gzipSync(raw)).run();
  const seeded=await send({...imported,p_pending_key:entry,p_pending_revision:'5',p_latest_revision:'3'});
  assert.equal(seeded.body.prepare.revision,'6');
  assert.equal(seeded.body.latest.revision,'4');
  assert.equal((await db.prepare('SELECT count(*) n FROM reverse_owners WHERE owner_hash=?').bind(owner).first()).n,3);
  if(!fast)delete API.worshipBase;
  const worship=async (op,req)=>{
   calls=0;
   const result=await gateway.fetch(new Request(origin+'/rest/v1/rpc/'+op+'_worship_service_v1',{
    method:'POST',headers:{origin,'x-mindex-write':'1','x-mindex-device':token,'content-type':'application/json'},body:JSON.stringify({req})
   }),{API,APP_ORIGIN:origin});
   return {body:await result.json(),calls};
  };
  const create={protocolVersion:1,serviceId:sid,requestId:randomUUID(),serviceDate:'2027-01-01',
   serviceTypeId:'external',metadataPatch:{title:'test'},sections:[],elements:[],document:{sourceText:''}};
  assert.equal((await worship('create',create)).body.committedRevision,'1');
  const edit={...create,expectedRevision:'1',requestId:randomUUID(),metadataPatch:{title:'edited'}};
  const saved=await worship('save',edit);
  assert.equal(saved.body.committedRevision,'2');
  assert.equal(saved.calls,fast?3:4);
  assert.equal((await worship('save',{...edit,requestId:randomUUID()})).body.message,'REVISION_CONFLICT');
  assert.equal((await worship('save',{...edit,requestId:randomUUID(),expectedRevision:'2',metadataPatch:{title:'later'}})).body.committedRevision,'3');
  const replay=await worship('save',edit);
  assert.equal(replay.body.replayed,true);
  assert.equal(replay.body.aggregate.service.title,'later');
  assert.equal(await API.revision('worship',sid),3);
  if(fast){
   assert.equal(await API.worshipBase(randomUUID(),1),null);
   assert.equal(await API.worshipBase(sid,4),null);
   const race=await Promise.all(['left','right'].map(title=>worship('save',{
    ...edit,expectedRevision:'3',requestId:randomUUID(),metadataPatch:{title}
   })));
   assert.equal(race.filter(x=>x.body.committedRevision==='4').length,1);
   assert.equal(race.filter(x=>x.body.message==='REVISION_CONFLICT').length,1);
   assert.equal(await API.revision('worship',sid),4);
   const cold=await db.prepare("SELECT revision,saved_at,sha256,hex(payload) AS packed FROM revisions WHERE kind='worship' AND id=? AND revision=1").bind(sid).first();
   const HISTORY={prepare:sql=>({bind:(...args)=>({first:async()=>{
    assert.match(sql,/FROM archives/);
    assert.deepEqual(args,['worship',sid,1]);
    return cold;
   }})})};
   const archived=api({APP:{prepare:()=>({bind:()=>({first:async()=>({revision:null})})})},HISTORY});
   assert.equal((await archived.worshipBase(sid,1)).body.service.title,'test');
  }
  console.log('PASS worship save, conflict, replay',saved.calls);
  console.log('PASS snapshot prepare D1 binding calls',fast?'batched':'legacy',first.calls,warm.calls,retry.calls);
 }
}
