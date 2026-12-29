import {drain,mirrorRevision} from './drain.mjs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {setTimeout as sleep} from 'node:timers/promises';

import {directTable,stageDirect} from './direct.mjs';
const isDirect=r=>r.startsWith('public.')&&directTable(r.slice(7));
const hashes=b=>createHash('sha256').update(b).digest('hex');
const tables=new Map([
 ['public.mindex_bulletins',['bulletin','service_id']],
 ['public.mindex_bulletin_templates',['template','template_key']],
 ['public.mindex_bulletin_monthly_schedules',['schedule','month']]
]);
async function privateRecord(APP,d){
 const buf=Buffer.from(JSON.stringify(d)),bytes=gzipSync(buf);
 if(bytes.length>950000||buf.length>8388608)throw Error('private record too large');
 const k=[d.owner_hash,d.scope,d.key];
 await APP.prepare('INSERT INTO imported_state VALUES(?,?,?,?,?,?) ON CONFLICT(owner_hash,scope,entry_key) DO UPDATE SET revision=excluded.revision,sha256=excluded.sha256,payload=excluded.payload WHERE excluded.revision>imported_state.revision')
  .bind(...k,Number(d.revision),hashes(buf),bytes).run();
 const row=await APP.prepare('SELECT revision,sha256,payload FROM imported_state WHERE owner_hash=? AND scope=? AND entry_key=?').bind(...k).first();
 const raw=gunzipSync(Buffer.from(row.payload),{maxOutputLength:8388608});
 if(row.revision!==Number(d.revision)||hashes(raw)!==row.sha256||!same(JSON.parse(raw),d))throw Error('private replica mismatch');
}
export async function syncBatch(pg,APP,options={}){
 const one=async(sql,...args)=>(await pg.query(sql,args)).rows[0]?.doc;
 const mirrored=new Set();
 return drain(pg,async({relation,key})=>{
  if(isDirect(relation)){
   const {doc,sampled}=(await pg.query('select (select to_jsonb(t) from '+relation+' t where id=$1) doc,((extract(epoch from statement_timestamp())*1000000)::bigint)::text sampled',[key.id])).rows[0];
   await stageDirect(APP,relation.slice(7),key.id,doc,sampled);
  }else if(relation==='mindex_state_private.entries'){
   const row=await one('select to_jsonb(e) doc from mindex_state_private.entries e where owner_hash=$1 and scope=$2 and key=$3',key.owner_hash,key.scope,key.key);
   if(!row)throw Error('missing private source');
   await privateRecord(APP,row);
  }else if(tables.has(relation)){
   const [kind,col]=tables.get(relation),id=key[col];
   const body=await one('select to_jsonb(t) doc from '+relation+' t where '+col+'=$1',id);
   if(!body)throw Error('missing bulletin source');
   await mirrorRevision(APP,{kind,id,revision:body.revision,label:relation.slice(7),body});
  }else if(relation==='mindex_single_song.records'){
   const body=await one('select public.get_single_praise_records_v1($1)->0 doc',[key.id]);
   if(body?.id!==key.id)throw Error('missing song source');
   await mirrorRevision(APP,{kind:'praise',id:key.id,revision:body.revision,label:body.metadata.title||'',body});
  }else if(relation.startsWith('public.mindex_worship_')){
   let id;
   if(relation==='public.mindex_worship_services')id=key.id;
   if(relation==='public.mindex_worship_sections')id=key.service_id;
   if(relation==='public.mindex_worship_elements')id=await one('select service_id doc from public.mindex_worship_sections where id=$1',key.section_id);
   if(relation==='public.mindex_worship_slides')id=await one('select service_id doc from public.mindex_worship_sections s join public.mindex_worship_elements e on s.id=e.section_id where e.id=$1',key.element_id);
   if(!id)throw Error('unresolved parent');
   if(mirrored.has(id))return true;
   const body=await one('select public.get_worship_service_v1($1) doc',id);
   if(body?.service?.id!==id)throw Error('missing service source');
   await mirrorRevision(APP,{kind:'worship',id,revision:Number(body.revision),label:body.service.title||'',sortKey:body.service.service_date,body});
   mirrored.add(id);
  }else throw Error('needs separate verification: '+relation);
  return true;
 },options);
}
// Run against the source while preparing. Stop only after the fence is visible and its queue empty.
export async function syncUntilFrozen(pg,APP,{signal,interval=3000,limit=100}={}){
 let acknowledged=0;
 for(;;){
  signal?.throwIfAborted();
  const {rows:[control]}=await pg.query('select frozen from mindex_cutover.control where singleton');
  const batch=await syncBatch(pg,APP,{limit,requireFrozen:control.frozen});
  acknowledged+=batch.acknowledged;
  if(control.frozen&&!batch.pending)return acknowledged;
  if(!batch.pending||!batch.acknowledged)await sleep(interval,undefined,{signal});
 }
}

// SQL Editor transfer. No grants, service keys or public export endpoints.
// The operator runs the returned SQL only on the same source. A changed stamp remains pending.
export async function applyEditorPage(APP,encoded){
 if(!Array.isArray(encoded)||encoded.length>32)throw Error('invalid page');
 const stamps=new Set();
 for(const line of encoded){
  if(typeof line!=='string'||line.length>16777216||!/^[a-zA-Z0-9+/]+=*$/.test(line))throw Error('invalid row');
  const {r,k,stamp,stamps:group=[stamp],sid,doc,sampled}=JSON.parse(Buffer.from(line,'base64').toString('utf8'));
  if((!doc&&!isDirect(r))||!Array.isArray(group)||!group.length||stamps.size+group.length>500||
     (group.length>1&&(r!=='public.mindex_worship_services'||k.id!==sid)))throw Error('invalid group');
  for(const value of group){
   if(typeof value!=='string'||!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value)||stamps.has(value))throw Error('missing or duplicate change');
   stamps.add(value);
  }
  if(isDirect(r)){
   await stageDirect(APP,r.slice(7),k.id,doc,sampled);
  }else if(r==='mindex_state_private.entries'){
   if(k.key!==doc.key||k.scope!==doc.scope||k.owner_hash!==doc.owner_hash)throw Error('private key mismatch');
   await privateRecord(APP,doc);
  }else if(tables.has(r)){
   const [kind,col]=tables.get(r);
   if(k[col]!==doc[col])throw Error('bulletin key mismatch');
   await mirrorRevision(APP,{kind,id:k[col],revision:doc.revision,label:r.slice(7),body:doc});
  }else if(r==='mindex_single_song.records'&&k.id===doc.id){
   await mirrorRevision(APP,{kind:'praise',id:k.id,revision:doc.revision,label:doc.metadata.title||'',body:doc});
  }else if(r.startsWith('public.mindex_worship_')&&sid&&sid===doc.service?.id){
   await mirrorRevision(APP,{kind:'worship',id:sid,revision:Number(doc.revision),label:doc.service.title||'',sortKey:doc.service.service_date,body:doc});
  }else throw Error('unresolved source');
 }
 return (stamps.size?"delete from mindex_cutover.dirty where stamp in ("+[...stamps].map(s=>"'"+s+"'").join(',')+");\n":'')+
 "select frozen,(select count(*) from mindex_cutover.dirty) pending from mindex_cutover.control where singleton;";
}
