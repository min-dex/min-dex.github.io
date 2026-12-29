// Operator-side incremental sync. No private data access, no deletion or source writes.
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {mirrorRevision} from './drain.mjs';
import {setTimeout as sleep} from 'node:timers/promises';
const types=[
 ['worship','worship_services','id','save_revision'],
 ['bulletin','bulletins','service_id','revision'],
 ['schedule','bulletin_monthly_schedules','month','revision'],
 ['template','bulletin_templates','template_key','revision']
];
async function list(client,table,id,rev){
 const map=new Map();
 let total;
 do{
  const start=map.size;
  const {data,error,count}=await client.from('mindex_'+table).select(id+','+rev,{count:'exact'}).order(id).range(start,start+199);
  if(error||!Number.isSafeInteger(count)||(total!==undefined&&total!==count)||(!data.length&&start<count))throw Error('source list changed or unavailable '+table);
  total=count;
  for(const row of data){
   if(!row[id]||map.has(row[id])||!Number.isSafeInteger(row[rev])||row[rev]<0)throw Error('invalid source revision');
   map.set(row[id],row[rev]);
  }
 }while(map.size<total);
 if(map.size!==total)throw Error('partial source');
 return map;
}
export async function syncPublic(client,APP,{apply=false}={}){
 const result={},changes=[];
 const guard=async()=>{
  if(await APP.prepare("SELECT 1 FROM sqlite_master WHERE name='reverse_window'").first())throw Error('replica closed for imports');
 };
 await guard();
 for(const [kind,table,col,rev] of types){
  const source=await list(client,table,col,rev);
  const {results}=await APP.prepare('SELECT id,revision FROM heads WHERE kind=? AND (?<>\'template\' OR label=\'mindex_bulletin_templates\')').bind(kind,kind).all();
  const current=new Map(results.map(x=>[x.id,x.revision]));
  const stats=result[kind]={source:source.size,target:current.size,changed:0,removed:0,ahead:0};
  for(const id of current.keys())if(!source.has(id))stats.removed++;
  // Legacy revision zero was imported at D1 revision one. Compare the original
  // service counter before accepting an equal head or advancing an offset.
  const legacy=new Set();
  if(kind==='worship'){
   const ids=[...current].filter(([id,v])=>v===1&&source.has(id)).map(([id])=>id);
   for(let i=0;i<ids.length;i+=4){
    const slice=ids.slice(i,i+4);
    const docs=await APP.batch(slice.map(id=>APP.prepare("SELECT sha256,hex(payload) AS data FROM revisions WHERE kind='worship' AND id=? AND revision=1").bind(id)));
    for(const [j,res] of docs.entries()){
     const row=res.results[0],id=slice[j];
     const raw=gunzipSync(Buffer.from(row.data,'hex'),{maxOutputLength:4194304});
     if(createHash('sha256').update(raw).digest('hex')!==row.sha256)throw Error('invalid replica digest');
     const {service}=JSON.parse(raw).body;
     if(service.id!==id||![0,1].includes(service.save_revision))throw Error('invalid legacy counter');
     if(!service.save_revision)legacy.add(id);
    }
   }
  }
  stats.offsetConflict=0;
  for(const [id,n] of source){
   if(legacy.has(id)){
    if(n!==0)stats.offsetConflict++;
    continue;
   }
   if(!n){stats.offsetConflict++;continue}
   const old=current.get(id)??0;
   if(old>Math.max(1,n))stats.ahead++;
   if(old>=Math.max(1,n))continue;
   stats.changed++;
   changes.push({kind,table,col,id,n});
  }
 }
 if(!apply)return result;
 if(Object.values(result).some(v=>v.ahead||v.removed||v.offsetConflict))throw Error('resolve missing or newer records first');
 for(const {kind,table,col,id,n} of changes){
  const {data:body,error}=kind==='worship'?await client.rpc('get_worship_service_v1',{sid:id}):
   await client.from('mindex_'+table).select('*').eq(col,id).single();
  if(error||!body||Number(body.revision)!==n||n<1||
    (kind==='worship'?body.service?.id:body[col])!==id)throw Error('source changed during sync');
  await guard();
  await mirrorRevision(APP,{kind,id,revision:n,body,label:kind==='worship'?body.service.title||'':'mindex_'+table,sortKey:body.service?.service_date||''});
 }
 return result;
}
export async function followPublic(client,APP,{rounds=2,interval=30000,apply=false,signal}={}){
 if(!Number.isInteger(rounds)||rounds<1||rounds>10||interval<5000)throw Error('polling limit');
 for(let i=0;i<rounds;i++){
  signal?.throwIfAborted();
  console.log(JSON.stringify(await syncPublic(client,APP,{apply})));
  if(i+1<rounds)await sleep(interval,undefined,{signal});
 }
}
