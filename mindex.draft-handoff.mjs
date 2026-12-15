import {createServerState} from './mindex.server-state.mjs';
const kinds=new Set(['praise','scripture','service','references','bulletin','bulletin-template']);
export function validHandoff(value,project){return value?.schema===1&&value.project===project&&kinds.has(value.kind)&&typeof value.id==='string'&&value.id.length>0&&typeof value.author==='string'&&typeof value.updatedAt==='number'&&value.draft&&typeof value.draft==='object';}
export function createDraftHandoff({rpc,token,project,author,changed=()=>{},announce=()=>{}}){
 let targets=null,legacy=false;
 async function scopedRpc(name,args){
  if(!legacy&&targets!==null&&(name==='mindex_state_read_v1'||name==='mindex_state_read_delta_v1')){
   const result=await rpc('mindex_handoff_read_v1',{...args,p_revisions:args.p_revisions||{},p_targets:targets});
   if(result.error?.code!=='PGRST202')return result;
   legacy=true;
  }
  return rpc(name,args);
 }
 const store=createServerState({rpc:scopedRpc,token,scope:'device'}),queue=new Map(),sent=new Map();
 let ready=false,busy=null,error=null,read=null;
 const prefix='mindex.handoff.draft.v1:';
 async function digest(identity){const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity));return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');}
 async function keyFor(kind,id){return prefix+author+':'+await digest(kind+':'+id)}
 async function select(identities){
  const next=await Promise.all([...identities].map(digest));
  targets=next;
  if(read)await read;
  if(busy)await busy;
  return refresh();
 }
 async function refresh(){
  if(busy||store.pending)return false;
  if(read)return read;
  read=store.load({incremental:ready}).then(updated=>{const notify=!ready||updated||error;ready=true;error=null;if(notify)changed();return true}).catch(e=>{error=e;changed();throw e}).finally(()=>{read=null});return read;
 }
 function publish(kind,id,draft,label=''){
  const serialized=JSON.stringify(draft),identity=kind+':'+id;
  if(!kinds.has(kind)||!id)throw Error('INVALID_HANDOFF');
  if((queue.get(identity)?.serialized??sent.get(identity))===serialized)return;
  queue.set(identity,{kind,id,draft:structuredClone(draft),label:String(label).slice(0,160),serialized,updatedAt:Date.now()});changed();
 }
 async function flush(){
  if(busy)return busy;
  busy=(async()=>{
   if(read)await read;
   if(!ready){await store.load();ready=true;}
   for(const key of store.pendingKeys())await store.retry(key);
   for(const identity of [...queue.keys()]){
    const {kind,id}=queue.get(identity);
    const key=await keyFor(kind,id),item=queue.get(identity);
    if(sent.get(identity)===item.serialized){
     queue.delete(identity);continue;
    }
    // Until confirmation, a lost response could mean the server has the new value.
    sent.delete(identity);
    await store.setItem(key,JSON.stringify({schema:1,project,author,...item,serialized:undefined}));
    sent.set(identity,item.serialized);if(queue.get(identity)===item)queue.delete(identity);
    announce();
   }
   error=null;
  })().catch(e=>{error=e;throw e}).finally(()=>{busy=null;changed();});return busy;
 }
 function list(kind,id){if(!ready)return [];return store.keys().filter(k=>k.startsWith(prefix)).flatMap(key=>{
  try{const value=JSON.parse(store.getItem(key));return validHandoff(value,project)&&(!kind||value.kind===kind)&&(!id||value.id===id)?[{...value,key}]:[]}catch{return []}
 }).sort((a,b)=>b.updatedAt-a.updatedAt);}
 // Compare only at startup. Explicit edits always belong to this author.
 function missingDrafts(latest){
  const missing=new Map(latest);
  for(const key of store.keys()){
   if(!missing.size)break;
   if(!key.startsWith(prefix))continue;
   let row;
   try{row=JSON.parse(store.getItem(key))}catch{continue}
   if(!validHandoff(row,project))continue;
   const identity=row.kind+':'+row.id;
   if(missing.has(identity)&&JSON.stringify(row.draft)===JSON.stringify(missing.get(identity)))missing.delete(identity);
  }
  return missing;
 }
 return {refresh,select,publish,flush,list,missingDrafts,get pending(){return queue.size>0||store.pending||!!busy},get error(){return error},get ready(){return ready}};
}
