// Trusted pre-cutover coordinator. Read only the requesting device's source scope.
// Do not expose this adapter as a browser endpoint or retain the capability.
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {api} from './api.mjs';
const hash=data=>createHash('sha256').update(data).digest('hex');
// Retry only transient transport failures. Batch replay uses the same CAS
// predicates and is followed by exact value and request ID verification.
async function transport(op){
 for(let retry=0;;retry++){
  try{return await op()}catch(error){
   if(retry>=2||!/network connection lost|ECONNRESET|socket hang up/i.test(error.message))throw error;
   await new Promise(resolve=>setTimeout(resolve,150*2**retry));
  }
 }
}
const guard=async APP=>{
 if(await transport(()=>APP.prepare("SELECT 1 FROM sqlite_master WHERE name='reverse_window'").first()))throw Error('imports closed');
};
export async function syncDevice(APP,source,token){
 if(!/^[a-f0-9]{64}$/.test(token)||typeof token!=='string')throw Error('device required');
 await guard(APP);
 const owner=hash(token);
 const {results}=await transport(()=>APP.prepare("SELECT entry_key,revision FROM imported_state WHERE owner_hash=? AND scope='device'").bind(owner).all());
 const known=new Map(results.map(r=>[r.entry_key,r.revision]));
 const args={p_token:token,p_scope:'device',p_revisions:Object.fromEntries([...known].map(([k,n])=>[k,String(n)]))};
 let {data,error}=await source.rpc('mindex_state_read_delta_v1',args);
 if(error?.code==='57014'){
  const rows=[];
  let after=null,version,total;
  do{
   const page=await source.rpc('mindex_state_read_page_v1',{p_token:token,p_scope:'device',p_after:after});
   const d=page.data;
   if(page.error||!d?.version||!Number.isSafeInteger(d.total)||d.total<0||!Array.isArray(d.rows)||
    (after!==null&&(version!==d.version||total!==d.total))||(!d.rows.length&&d.total))throw Error('unstable device snapshot');
   ({version,total}=d);
   rows.push(...d.rows);
   after=d.rows.at(-1)?.key;
   if(rows.length>total||rows.length!==new Set(rows.map(r=>r.key)).size)throw Error('invalid page');
  }while(rows.length<total);
  const keys=new Set(rows.map(r=>r.key));
  for(const k of known.keys())if(!keys.has(k))throw Error('missing device state');
  data=rows.filter(r=>String(known.get(r.key))!==r.revision);
 }else if(error)throw Error('source delta rejected');
 if(!Array.isArray(data)||new Set(data.map(r=>r.key)).size!==data.length)throw Error('invalid device delta');
 const writes=data.map(r=>{
  const n=Number(r.revision),old=known.get(r.key)??0;
  if(typeof r.key!=='string'||!r.key||r.key.length>512||!Number.isSafeInteger(n)||n<=old||
    !(r.value===null||typeof r.value==='string')||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(r.requestId))throw Error('invalid device revision');
  const raw=Buffer.from(JSON.stringify({owner_hash:owner,scope:'device',key:r.key,revision:n,value:r.value,request_id:r.requestId}));
  const packed=gzipSync(raw);
  if(packed.length>950000||raw.length>8388608)throw Error('private record too large');
  return APP.prepare(`INSERT INTO imported_state SELECT ?,'device',?,?,?,?
   WHERE NOT EXISTS(SELECT 1 FROM sqlite_master WHERE name='reverse_window')
   ON CONFLICT(owner_hash,scope,entry_key) DO UPDATE SET revision=excluded.revision,sha256=excluded.sha256,payload=excluded.payload
   WHERE imported_state.revision=?`).bind(owner,r.key,n,hash(raw),packed,old);
 });
 const reader=api({APP});
 for(let i=0;i<writes.length;i+=8){
  await transport(()=>APP.batch(writes.slice(i,i+8)));
  for(const row of data.slice(i,i+8)){
   const [saved]=await transport(()=>reader.importedState(owner,'device','',row.key));
   if(!saved||saved.value!==row.value||saved.key!==row.key||saved.requestId!==row.requestId||saved.revision!==String(row.revision))throw Error('device replica conflict');
  }
 }
 await guard(APP);
 return data.length;
}
