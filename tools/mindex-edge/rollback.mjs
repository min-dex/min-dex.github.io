import {verifyRetirements} from './media-retention.mjs';
// Trusted offline coordinator. No public endpoint or credential lookup.
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {isDeepStrictEqual as same} from 'node:util';
import {verifyObject,publishMedia} from './rollback-media.mjs';
export {uploadForRollback} from './rollback-media.mjs';
import {api,unpack} from './api.mjs';
import {readFile} from 'node:fs/promises';

const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const hash=b=>createHash('sha256').update(b).digest('hex');
import {directSQL,seedDDL} from './direct.mjs';
const tracked="kind IN ('calendar','worship','praise','bulletin','schedule','template','settings')";
const key=x=>x.kind+':'+x.id;
const rows=async(db,sql,...args)=>(await db.prepare(sql).bind(...args).all()).results;
const heads=db=>rows(db,'SELECT kind,id,revision FROM heads WHERE '+tracked+' ORDER BY kind,id');

// One irreversible checkpoint per isolated replica. Start with writers paused.
// Triggers cover every revision in the same transaction, including failed CAS retries.
export async function beginRollbackWindow(db){
 check(!await db.prepare("SELECT 1 FROM heads WHERE kind='settings' LIMIT 1").first(),'unmapped settings');
 const journal=await readFile(new URL('worship-replay.sql',import.meta.url),'utf8');
 const sql=[journal.trim(),seedDDL,
  'CREATE TABLE reverse_window (id INTEGER PRIMARY KEY CHECK(id=1), sealed INTEGER NOT NULL)',
  'CREATE TABLE reverse_direct(seq INTEGER PRIMARY KEY,source TEXT NOT NULL,payload TEXT NOT NULL,digest TEXT NOT NULL)',
  'CREATE TABLE reverse_direct_count(id INTEGER PRIMARY KEY CHECK(id=1),n INTEGER NOT NULL)',
  'INSERT INTO reverse_direct_count VALUES(1,0)',
  `CREATE TRIGGER reverse_direct_append AFTER INSERT ON reverse_direct BEGIN
   SELECT CASE WHEN NEW.seq IS NOT (SELECT n+1 FROM reverse_direct_count WHERE id=1)
    OR (SELECT sealed FROM reverse_window WHERE id=1) IS NOT 0 THEN RAISE(ABORT,'direct journal closed or incomplete') END;
   UPDATE reverse_direct_count SET n=NEW.seq WHERE id=1; END`,
  'CREATE INDEX reverse_direct_source ON reverse_direct(source,seq)',
  'INSERT INTO reverse_window VALUES(1,0)',
  // Preserve the pre-cutover manifest even if a client tries to remove both
  // a file and its row. New uploads have a separate recovery journal.
  ...['DELETE','UPDATE'].map(op=>`CREATE TRIGGER reverse_media_base_${op} BEFORE ${op} ON media_objects
   WHEN NOT EXISTS(SELECT 1 FROM reverse_media WHERE path=OLD.path)
   BEGIN SELECT RAISE(ABORT,'protected baseline media'); END`),
  'CREATE TABLE reverse_base AS SELECT kind,id,revision FROM heads WHERE '+tracked,
  'CREATE TABLE reverse_owners(id TEXT PRIMARY KEY,device TEXT NOT NULL,owner_hash TEXT NOT NULL,scope TEXT NOT NULL,entry_key TEXT NOT NULL,UNIQUE(owner_hash,scope,entry_key))',
  `CREATE TRIGGER reverse_owner BEFORE INSERT ON revisions WHEN NEW.kind='settings'
   AND NOT EXISTS(SELECT 1 FROM reverse_owners WHERE id=NEW.id)
   BEGIN SELECT RAISE(ABORT,'unmapped state'); END`,
  'CREATE TABLE reverse_groups(scope TEXT,request_id TEXT,sha256 TEXT,payload BLOB,PRIMARY KEY(scope,request_id))',
  'CREATE TABLE reverse_members(kind TEXT,id TEXT,revision INTEGER,request_id TEXT,scope TEXT,group_id TEXT,PRIMARY KEY(kind,id,revision),FOREIGN KEY(scope,group_id) REFERENCES reverse_groups(scope,request_id))',
  'CREATE TABLE reverse_events (seq INTEGER PRIMARY KEY,kind TEXT,id TEXT,revision INTEGER,request_id TEXT,sha256 TEXT,UNIQUE(kind,id,revision))',
  'CREATE TABLE reverse_retired(path TEXT PRIMARY KEY,sha256 TEXT NOT NULL,request_id TEXT NOT NULL UNIQUE)',
  'CREATE TABLE reverse_media (path TEXT PRIMARY KEY,bytes INTEGER NOT NULL,sha256 TEXT NOT NULL,mime TEXT NOT NULL,ready INTEGER NOT NULL)',
  ...['INSERT','UPDATE'].map(op=>`CREATE TRIGGER reverse_intent_${op} AFTER ${op} ON heads
   WHEN NEW.kind='worship' AND NOT EXISTS(
    SELECT 1 FROM worship_replay w JOIN revisions r USING(id,revision,request_id)
    WHERE r.kind='worship' AND w.id=NEW.id AND w.revision=NEW.revision)
   AND NOT EXISTS(SELECT 1 FROM reverse_members m WHERE m.kind=NEW.kind AND m.id=NEW.id AND m.revision=NEW.revision AND m.scope='calendar')
   BEGIN SELECT RAISE(ABORT,'missing worship intent'); END`),
  // A successful write outside the replay set would silently disappear on rollback.
  ...['INSERT','UPDATE'].map(op=>`CREATE TRIGGER reverse_scope_${op} BEFORE ${op} ON heads
   WHEN NOT (NEW.${tracked}) OR (NEW.kind='calendar' AND NOT EXISTS(
    SELECT 1 FROM reverse_members m WHERE m.kind=NEW.kind AND m.id=NEW.id AND m.revision=NEW.revision AND m.scope='calendar'))
   BEGIN SELECT RAISE(ABORT,'unsupported rollback scope'); END`),
  `CREATE TRIGGER reverse_scope_revision BEFORE INSERT ON revisions
   WHEN NOT (NEW.${tracked}) OR (NEW.kind='calendar' AND NOT EXISTS(
     SELECT 1 FROM reverse_members m WHERE m.kind=NEW.kind AND m.id=NEW.id AND m.revision=NEW.revision AND m.request_id=NEW.request_id AND m.scope='calendar'))
   BEGIN SELECT RAISE(ABORT,'unsupported rollback scope'); END`,
  "CREATE TRIGGER reverse_no_delete BEFORE DELETE ON heads WHEN NOT EXISTS(SELECT 1 FROM reverse_members m JOIN revisions r USING(kind,id,revision,request_id) WHERE m.kind=OLD.kind AND m.id=OLD.id AND m.revision=OLD.revision+1 AND (m.scope='delete:'||OLD.id OR (OLD.kind='praise' AND m.scope='songs'))) BEGIN SELECT RAISE(ABORT,'unsupported rollback deletion'); END",
  "CREATE TRIGGER reverse_track AFTER INSERT ON revisions WHEN NEW.kind IN ('calendar','worship','praise','bulletin','schedule','template','settings') BEGIN SELECT CASE WHEN (SELECT sealed FROM reverse_window WHERE id=1) IS NOT 0 THEN RAISE(ABORT,'reverse window closed') END; INSERT INTO reverse_events(kind,id,revision,request_id,sha256) VALUES(NEW.kind,NEW.id,NEW.revision,NEW.request_id,NEW.sha256); END"];
 await db.batch(sql.map(q=>db.prepare(q)));
}


async function inventory(db,bucket,files){
 const expected=new Map((await rows(db,'SELECT path,bytes FROM media_objects')).map(m=>[m.path,m.bytes]));
 for(const m of files)check(expected.get(m.path)===m.bytes,'missing media entry');
 let cursor;
 do{
  const page=await bucket.list({cursor,limit:500});
  for(const obj of page.objects){
   check(expected.get(obj.key)===obj.size,'untracked or resized media');
   expected.delete(obj.key);
  }
  cursor=page.truncated?page.cursor:undefined;
 }while(cursor);
 check(!expected.size,'missing media');
}

const intentQuery='SELECT sha256,hex(payload) packed FROM worship_replay WHERE id=? AND revision=? AND request_id=?';
// Only cache immutable compressed rows within one sealed attempt. Bound both the
// total hex size and each D1 response. Large or historical rows use normal reads.
async function preload(db,events){
 const source=api({APP:db}),packed=new Map(),intents=new Map(),seen=new Set();
 const ident=(kind,id,n)=>JSON.stringify([kind,id,n]);
 let pending=[],bytes=0,remaining=16*1024*1024;
 async function flush(){
  if(!pending.length)return;
  const batch=await db.batch(pending.map(x=>x.query));
  check(batch.length===pending.length,'short rollback batch');
  batch.forEach(({results},i)=>{
   check(results.length===1,'missing rollback row');
   const {map,key}=pending[i];
   map.set(key,results[0]);
  });
  pending=[];bytes=0;
 }
 async function queue(map,key,size,query){
  if(!size||size>750000||size>remaining)return;
  if(bytes+size>750000||pending.length>=24)await flush();
  pending.push({map,key,query});bytes+=size;remaining-=size;
 }
 for(const {kind,id,revision:n,request_id,seq,bytes:size,priorBytes,intentBytes} of events){
  for(const [v,len] of [[n,size],[n-1,priorBytes]]){
   const k=ident(kind,id,v);
   if(!len||seen.has(k)||v<1)continue;
   seen.add(k);
   await queue(packed,k,len,db.prepare('SELECT revision,saved_at,sha256,hex(payload) packed FROM revisions WHERE kind=? AND id=? AND revision=?').bind(kind,id,v));
  }
  if(intentBytes)await queue(intents,seq,intentBytes,db.prepare(intentQuery).bind(id,n,request_id));
 }
 await flush();
 return {intents,store:{...source,async read(kind,id,n){
  const row=packed.get(ident(kind,id,n));
  return row?unpack(row):source.read(kind,id,n);
 }}};
}
async function plan(db){
 const base=await rows(db,'SELECT * FROM reverse_base');
 const initial=new Map(base.map(v=>[key(v),v.revision]));
 const cursor=new Map(initial);
 const events=await rows(db,`SELECT e.*,r.request_id AS rid,r.sha256 AS receipt_sha,
 length(r.payload) AS bytes,length(prev.payload) AS priorBytes,length(w.payload) AS intentBytes
 FROM reverse_events e LEFT JOIN revisions r USING(kind,id,revision)
 LEFT JOIN revisions prev ON prev.kind=e.kind AND prev.id=e.id AND prev.revision=e.revision-1
 LEFT JOIN worship_replay w ON e.kind='worship' AND w.id=e.id AND w.revision=e.revision AND w.request_id=e.request_id
 ORDER BY e.seq`);
 const owners=new Map((await rows(db,'SELECT * FROM reverse_owners')).map(o=>[o.id,o]));
 const {store,intents}=await preload(db,events);
 const byEvent=new Map(events.map(e=>[JSON.stringify([e.kind,e.id,e.revision,e.request_id]),e]));
 for(const row of await rows(db,'SELECT scope,request_id FROM reverse_groups')){
  const data=await db.prepare('SELECT sha256,hex(payload) raw FROM reverse_groups WHERE scope=? AND request_id=?').bind(row.scope,row.request_id).first();
  const bytes=gunzipSync(Buffer.from(data.raw,'hex'),{maxOutputLength:4194304});
  check(hash(bytes)===data.sha256,'group checksum');
  const {linked,group}=JSON.parse(bytes),members=group.map(g=>byEvent.get(JSON.stringify(g)));
  const receipt=await db.prepare('SELECT request_hash FROM operation_receipts WHERE scope=? AND request_id=?').bind(row.scope,row.request_id).first();
  check(receipt?.request_hash===hash(JSON.stringify(linked)),'linked receipt mismatch');
  check(linked.requestId===row.request_id&&members.length&&members.every((m,i)=>m&&!m.group&&m.seq===members[0].seq+i),'missing group member');
  const root=members[0],deletion=row.scope==='delete:'+root.id;
  const songs=row.scope==='songs';
  if(songs){
   check(['create','same_song','related','delete'].includes(linked.operation)&&members.every(m=>m.kind==='praise'&&m.request_id===row.request_id),'invalid praise group');
   if(linked.operation==='delete')check(members.some(m=>m.id===linked.id),'missing deleted song');
  }else if(deletion){
   check(root.kind==='worship'&&linked.confirmDelete===true&&linked.serviceId===root.id&&linked.expectedRevision===String(root.revision-1),'invalid delete');
   const bulletin=initial.has('bulletin:'+root.id)||events.some(e=>e.seq<root.seq&&e.kind==='bulletin'&&e.id===root.id);
   check(members.length===(bulletin?2:1)&&(!bulletin||(members[1].kind==='bulletin'&&members[1].id===root.id)),'missing bulletin guard');
  }else{
   check(row.scope==='calendar'&&root.kind==='calendar'&&linked.calendarId===root.id&&linked.requests.length===members.length-1,'invalid calendar');
   for(const e of members.slice(1))check(e.kind==='worship'&&linked.requests.some(r=>r.serviceId===e.id&&r.requestId===e.request_id&&r.expectedRevision===String(e.revision-1)),'invalid linked service');
  }
  for(const e of members)e.group={root,members,linked,deletion,songs};
 }
 for(const [i,e] of events.entries()){
  const k=key(e),n=cursor.get(k)??0;
  if(e.kind==='settings'){
   e.owner=owners.get(e.id);
   check(e.owner && hash(JSON.stringify([e.owner.device,e.owner.entry_key]))===e.id,'state identity');
   e.seed=e.request_id==='import-'+e.sha256;
  }
  check(e.seq===i+1 && (e.seed?n===0:e.revision===n+1),'missing revision');
  cursor.set(k,e.revision);
  if(e.kind==='worship' && n){
   const baseRevision=initial.get(k);
   if(baseRevision===1 && (await store.read('worship',e.id,1)).body.service.save_revision===0)e.offset=1;
  }
  check(e.rid===e.request_id&&e.receipt_sha===e.sha256,'receipt mismatch');
  const {body}=await store.read(e.kind,e.id,e.revision);
  if(e.group?.deletion||e.group?.songs&&e.group.linked.operation==='delete'&&e.id===e.group.linked.id){
   check(n>0&&body===null,'invalid tombstone');cursor.delete(k);continue;
  }
  if(e.kind==='calendar')check(e.group&&body.id===e.id&&n>0,'invalid calendar record');
  else check(body && Number(body.revision)===e.revision,'invalid document or unsupported deletion');
  if(e.group?.songs)check(body.id===e.id,'praise identity');
  if(e.group)continue;
  if(e.kind==='settings'){
   check(e.owner.scope==='shared'?e.owner.owner_hash==='shared':
    /^(device|session:[a-f0-9-]{36})$/.test(e.owner.scope)&&/^[a-f0-9]{64}$/.test(e.owner.owner_hash),'invalid owner');
   check(body.key===e.owner.entry_key && (body.value===null||typeof body.value==='string'),'invalid state');
   if(e.seed){
    const [original]=await store.importedState(e.owner.owner_hash,e.owner.scope,body.key,body.key);
    check(same(original,body),'state seed mismatch');
   }else check(body.requestId===e.request_id,'state receipt');
  }
  if(e.kind==='worship'){
   const intent=intents.get(e.seq)??await db.prepare(intentQuery).bind(e.id,e.revision,e.request_id).first();
   check(intent,'missing worship intent');
   const raw=gunzipSync(Buffer.from(intent.packed,'hex'),{maxOutputLength:4194304});
   check(hash(raw)===intent.sha256,'intent checksum');
   e.req=JSON.parse(raw);
   check(e.req.serviceId===e.id && e.req.requestId===e.request_id && (n?e.req.expectedRevision===String(n):e.req.expectedRevision==null),'intent mismatch');
  }
 }
 check(same(cursor,new Map((await heads(db)).map(v=>[key(v),v.revision]))),'unrecorded head');
 return {events,store};
}

function canonical(kind,b){
 if(!b)return null;
 if(kind==='calendar'){const {updated_at,...row}=b;return row}
 if(kind==='settings')return {key:b.key,value:b.value,revision:String(b.revision),requestId:b.requestId};
 if(kind==='bulletin')return {service_id:b.service_id,revision:Number(b.revision),content:b.content,layout:b.layout};
 if(kind==='praise'||kind==='schedule')return b;
 if(kind==='template'){
  const {updated_at,...fields}=b;
  return fields;
 }
 const clean=({created_at,updated_at,...v})=>v;
 const ordered=a=>a.map(clean).sort((x,y)=>x.id.localeCompare(y.id));
 const {save_revision,...service}=clean(b.service);
 return {revision:Number(b.revision),service,sections:ordered(b.sections),elements:ordered(b.elements),slides:ordered(b.slides)};
}
async function apply(db,store,e){
 const {kind,id,revision:n}=e;
 const one=async(q,...args)=>(await db.query(q,args)).rows[0];
 const stateKey=kind==='settings'?[e.owner.owner_hash,e.owner.scope,e.owner.entry_key]:null;
 const current=async()=>kind==='settings'?await one('SELECT key,value,revision::text,request_id AS "requestId" FROM mindex_state_private.entries WHERE owner_hash=$1 AND scope=$2 AND key=$3 FOR UPDATE',...stateKey):
  kind==='worship'?(await one('SELECT public.get_worship_service_v1($1) AS doc',id)).doc:
  kind==='praise'?(await one('SELECT public.get_single_praise_records_v1($1) AS docs',[id])).docs[0]:
  kind==='schedule'?await one('SELECT * FROM public.mindex_bulletin_monthly_schedules WHERE month=$1 FOR UPDATE',id):
  kind==='template'?await one('SELECT template_key,title,department,effective_from::text,layout,common,revision FROM public.mindex_bulletin_templates WHERE template_key=$1 FOR UPDATE',id):
  await one('SELECT * FROM public.mindex_bulletins WHERE service_id=$1 FOR UPDATE',id);
 const before=await current();
 const v=before?Number(before.revision)+(e.offset??0):0;
 const match=async(row,rev)=>same(canonical(kind,e.offset&&row?{...row,revision:Number(row.revision)+e.offset}:row),canonical(kind,(await store.read(kind,id,rev)).body));
 if(v){
  check(v<=await store.revision(kind,id) && await match(before,v),'source conflict');
  if(v>=n)return false;
 }
 check(!e.seed && v===n-1 && (v||!before),'source revision conflict');
 await writeRevision(one,store,e,v);
 check(await match(await current(),n),'restore readback mismatch');
 return true;
}
async function writeRevision(one,store,e,v){
 const {kind,id,revision:n,request_id:requestId}=e;
 const stateKey=kind==='settings'?[e.owner.owner_hash,e.owner.scope,e.owner.entry_key]:null;
 const {body}=await store.read(kind,id,n);
 if(kind==='settings'){
  const digest=hash(v+':'+(body.value??'')+(body.value===null?':deleted':':value'));
  await one(`insert into mindex_state_private.entries(owner_hash,scope,key,value,revision,request_id,request_digest)
   select $1,$2,$3,$4,$5,$6,$7
   where coalesce(octet_length($4::text),0) + (
    select coalesce(sum(octet_length(value)),0) from mindex_state_private.entries
    where owner_hash=$1 and (scope,key)<>($2,$3)) <= 33554432
   on conflict(owner_hash,scope,key) do update set value=excluded.value,revision=excluded.revision,
   request_id=excluded.request_id,request_digest=excluded.request_digest,updated_at=now()
   where mindex_state_private.entries.revision=$5::bigint-1 returning revision`,...stateKey,body.value,n,requestId,digest);
 }else if(kind==='worship'){
  await one(v?'SELECT public.save_worship_service_v1($1)':'SELECT public.create_worship_service_v1($1)',e.offset?{...e.req,expectedRevision:String(v-e.offset)}:e.req);
 }else if(kind==='praise'){
  await one('SELECT public.save_single_praise_record_v1($1)',{requestId,expectedRevision:v,record:{...body,revision:v}});
 }else if(kind==='schedule'){
  if(v)await one('UPDATE public.mindex_bulletin_monthly_schedules SET events=$1 WHERE month=$2 AND revision=$3 RETURNING revision',body.events,id,v);
  else await one('INSERT INTO public.mindex_bulletin_monthly_schedules(month,events) VALUES($1,$2) RETURNING revision',id,body.events);
 }else if(kind==='template'){
  const fields=[id,body.title,body.department,body.effective_from,body.layout,body.common];
  if(v)await one('UPDATE public.mindex_bulletin_templates SET title=$2,department=$3,effective_from=$4,layout=$5,common=$6 WHERE template_key=$1 AND revision=$7 RETURNING revision',...fields,v);
  else await one('INSERT INTO public.mindex_bulletin_templates(template_key,title,department,effective_from,layout,common) VALUES($1,$2,$3,$4,$5,$6) RETURNING revision',...fields);
 }else if(v){
  await one('UPDATE public.mindex_bulletins SET content=$1,layout=$2 WHERE service_id=$3 AND revision=$4 RETURNING revision',body.content,body.layout,id,v);
 }else{
  await one('INSERT INTO public.mindex_bulletins(service_id,content,layout) VALUES($1,$2,$3) RETURNING revision',id,body.content,body.layout);
 }

}

// Call after draining writers. Target storage must implement R2 get and conditional put.
// Media is create-only, verified before publishing database references. Retries reuse exact bytes.
async function prepareRollback({APP,VIDEO,target}){
 const media=await rows(APP,'SELECT * FROM reverse_media ORDER BY path');
 for(const m of media)if(!m.ready){
  await verifyObject(VIDEO,m);
  await publishMedia(APP,m);
 }
 await APP.prepare('UPDATE reverse_window SET sealed=1 WHERE NOT EXISTS(SELECT 1 FROM reverse_media WHERE ready=0)').run();
 check(await APP.prepare('SELECT sealed FROM reverse_window').first('sealed')===1,'pending uploads');
 const {events,store}=await plan(APP);
 const hidden=await verifyRetirements(APP,VIDEO,target);
 const files=(await rows(APP,'SELECT * FROM reverse_media ORDER BY path')).filter(m=>!hidden.has(m.path));
 check(!await APP.prepare('SELECT 1 FROM reverse_media r LEFT JOIN media_objects m USING(path) WHERE m.sha256 IS NOT r.sha256 OR m.mime IS NOT r.mime LIMIT 1').first(),'media metadata mismatch');
 await inventory(APP,VIDEO,files);
 let copied=0;
 for(const m of files){
  const etag=await verifyObject(VIDEO,m);
  if(!await target.head(m.path)){
   const source=await VIDEO.get(m.path,{onlyIf:{etagMatches:etag}});
   check(source?.body,'media changed');
   if(await target.put(m.path,source.body,{onlyIf:{etagDoesNotMatch:'*'},sha256:m.sha256,httpMetadata:{contentType:m.mime}}))copied++;
  }
  await verifyObject(target,m);
 }
 return {events,store,files,copied};
}
export async function rollback({APP,VIDEO,pg,target,legacyFence=false}){
 const {events,store,files,copied}=await prepareRollback({APP,VIDEO,target});
 let applied=0;
 const direct=await directSQL(APP,param);
 if(direct.length||events.some(e=>e.group)){
  check(legacyFence,'linked rollback requires legacy fence');
  try{await pg.query(rendered([...await renderEvents(events,store),...direct],true))}
  catch(err){await pg.query('ROLLBACK');throw err}
  return {events:events.length,applied:events.filter(e=>!e.seed).length,files:files.length,copied};
 }
 await pg.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
 try{
  if(legacyFence){
   const flip=await pg.query('UPDATE mindex_cutover.control SET frozen=false WHERE singleton AND frozen RETURNING singleton');
   check(flip.rowCount===1,'legacy fence not held');
  }
  for(const e of events)if(await apply(pg,store,e))applied++;
  await pg.query('COMMIT');
 }catch(error){await pg.query('ROLLBACK');throw error}
 return {events:events.length,applied,files:files.length,copied};
}

// Inject an already authorized Storage bucket. No service keys or login in this module.
// Missing is the only error treated as absence. Never upsert, even on a lost response.
export function storageTarget(bucket,privateArchive){
 const get=async path=>{
  const {data,error}=await bucket.download(path);
  if(error){
   if(Number(error.statusCode??error.status)===404)return null;
   throw Error('storage read failed');
  }
  return {size:data.size,httpMetadata:{contentType:data.type},body:data.stream()};
 };
 const target={get,async head(path){
  const file=await get(path);
  if(file)await file.body.cancel();
  return file;
 },async put(path,stream,options){
  const bytes=await new Response(stream).arrayBuffer();
  check(hash(Buffer.from(bytes))===options.sha256,'media checksum');
  const {error}=await bucket.upload(path,bytes,{contentType:options.httpMetadata.contentType,upsert:false});
  if(error)throw Error('storage create failed');
  return true;
 }};
 if(privateArchive){
  check(privateArchive!==bucket,'separate archive required');
  const archive=storageTarget(privateArchive);
  target.verifyArchive=async file=>{await verifyObject(archive,file);return true};
  // Operator only. Preserve the original even after a successful copy.
  target.archiveCopy=async file=>{
   if(!await archive.head(file.path)){
    const source=await get(file.path);
    check(source?.size===file.bytes&&source.httpMetadata.contentType===file.mime,'source metadata conflict');
    await archive.put(file.path,source.body,{sha256:file.sha256,httpMetadata:source.httpMetadata});
   }
   return target.verifyArchive(file);
  };
 }
 return target;
}

// Keep all user data out of SQL syntax, including dollar quotes and backslashes.
function literal(x){
 if(x===null)return 'NULL';
 if(typeof x==='number'&&Number.isSafeInteger(x))return String(x);
 const value=typeof x==='string'?x:JSON.stringify(x);
 return "'"+Buffer.from(value).toString('hex')+"'";
}
function param(x){
 if(x===null||typeof x==='number')return literal(x);
 return "convert_from(decode("+literal(x)+",'hex'),'UTF8')";
}
function currentSQL(e){
 const id=param(e.id);
 switch(e.kind){
 case 'calendar':return "(select to_jsonb(c)-'updated_at' from public.mindex_sunday_calendar c where id="+id+"::uuid)";
 case 'settings':return '(select jsonb_build_object(\'key\',key,\'value\',value,\'revision\',revision::text,\'requestId\',request_id) from mindex_state_private.entries where owner_hash='+param(e.owner.owner_hash)+' and scope='+param(e.owner.scope)+' and key='+param(e.owner.entry_key)+')';
 case 'praise':return '(public.get_single_praise_records_v1(array['+id+'])->0)::jsonb';
 case 'schedule':return '(select to_jsonb(t) from public.mindex_bulletin_monthly_schedules t where month='+id+')';
 case 'template':return "(select to_jsonb(t)-'updated_at'-'created_at' from public.mindex_bulletin_templates t where template_key="+id+')';
 case 'bulletin':return "(select jsonb_build_object('service_id',service_id,'revision',revision,'content',content,'layout',layout) from public.mindex_bulletins where service_id="+id+'::uuid)';
 case 'worship':{
  const parts=['sections','elements','slides'].map(k=>"'"+k+"',(select coalesce(jsonb_agg(x-'created_at'-'updated_at' order by (x->>'id') collate \"C\"),'[]') from jsonb_array_elements(d->'"+k+"') x)");
  return "(select case when d->'service'->>'id' is not null then jsonb_build_object('revision',(d->>'revision')::bigint+"+(e.offset||0)+",'service',(d->'service')-'save_revision'-'created_at'-'updated_at',"+parts.join(',')+") end from (select public.get_worship_service_v1("+id+"::uuid)::jsonb d) s)";
 }
 default:throw Error('unsupported editor event');
 }
}
export async function editorRollback(options,{commit=false}={}){
 const {events,store}=await prepareRollback(options);
 return rendered([...await renderEvents(events,store),...await directSQL(options.APP,param)],commit);
}
function rendered(lines,commit){
 return [...lines,'END $restore$;',commit?'COMMIT;':'ROLLBACK;'].join('\n');
}
async function renderEvents(events,store){
 const lines=["BEGIN ISOLATION LEVEL SERIALIZABLE;","SET LOCAL lock_timeout='2s';","SET LOCAL search_path=pg_catalog,public,pg_temp;",
 "DO $restore$ BEGIN","UPDATE mindex_cutover.control SET frozen=false WHERE singleton AND frozen;",
 "IF NOT FOUND THEN RAISE EXCEPTION 'legacy fence not held'; END IF;"];
 for(const e of events){
  const v=e.seed?e.revision:e.revision-1;
  const verify=async n=>{
   const doc=n?canonical(e.kind,(await store.read(e.kind,e.id,n)).body):null;
   lines.push("IF "+currentSQL(e)+" IS DISTINCT FROM "+param(doc)+"::jsonb THEN RAISE EXCEPTION 'restore mismatch event "+e.seq+" revision "+n+"'; END IF;");
  };
  if(e.group){
   const {root,linked,members,deletion}=e.group;
   if(e!==root)continue;
   if(e.group.songs){
    const guardSong=async after=>{
     for(const m of members){
      const n=m.revision-(after?0:1);
      const expected=n?(await store.read('praise',m.id,n)).body:null;
      lines.push("IF "+currentSQL(m)+" IS DISTINCT FROM "+param(expected)+"::jsonb THEN RAISE EXCEPTION 'song restore mismatch "+m.seq+"'; END IF;");
     }
    };
    await guardSong(false);
    lines.push("PERFORM public.mutate_single_praise_v1("+param(linked)+"::jsonb);");
    await guardSong(true);
    continue;
   }
   const guard=async(after)=>{
    for(const m of members){
     const doc=canonical(m.kind,(await store.read(m.kind,m.id,m.revision-(after?0:1))).body);
     lines.push("IF "+currentSQL(m)+" IS DISTINCT FROM "+param(doc)+"::jsonb THEN RAISE EXCEPTION 'linked restore mismatch "+m.seq+"'; END IF;");
    }
   };
   if(deletion&&members.length===1)lines.push("IF EXISTS(SELECT 1 FROM public.mindex_bulletins WHERE service_id="+param(root.id)+"::uuid) THEN RAISE EXCEPTION 'unexpected bulletin'; END IF;");
   await guard(false);
   const req=structuredClone(linked);
   if(deletion&&root.offset)req.expectedRevision=String(root.revision-1-root.offset);
   if(!deletion)for(const m of members.slice(1))if(m.offset)req.requests.find(r=>r.serviceId===m.id).expectedRevision=String(m.revision-1-m.offset);
   lines.push("PERFORM public."+(deletion?'delete_worship_service_v1':'save_calendar_assignee_v1')+"("+param(req)+"::jsonb);");
   await guard(true);
   continue;
  }
  await verify(v);
  if(e.seed)continue;
  await writeRevision(async(q,...args)=>{
   const statement=q.replace(/^SELECT /,'PERFORM ').replace(/ returning revision$/i,'').replace(/\$(\d+)/g,(_,i)=>{
    const x=args[i-1];
    if(x==null)return 'NULL';
    if(typeof x==='number')return literal(x);
    const casts={worship:['jsonb'],praise:['jsonb'],bulletin:q.startsWith('UPDATE')?['jsonb','jsonb','uuid']:['uuid','jsonb','jsonb'],
     template:['text','text','text','date','jsonb','jsonb'],settings:['text','text','text','text','bigint','uuid','text'],schedule:['text','text']};
    const type=casts[e.kind][i-1];
    check(type,'missing bind type');
    return param(x)+'::'+type;
   });
   if(statement.includes('$restore$')||statement.includes('\0'))throw Error('unsafe SQL delimiter');
   lines.push(statement+';');
  },store,e,v);
  await verify(e.revision);
 }
 return lines;
}

// While the legacy trigger rejects writes, pass a separate private R2 bucket
// as target to editorRollback. Keep the original gateway in media-only mode.
// After the PG transaction reopens legacy storage, copy only the sealed set.
export async function finishMediaReplay({APP,escrow,target}){
 check(escrow&&target&&escrow!==target,'independent media target required');
 check(await APP.prepare('SELECT sealed FROM reverse_window WHERE id=1').first('sealed')===1,'journal not sealed');
 const files=await rows(APP,'SELECT m.* FROM reverse_media m LEFT JOIN reverse_retired r USING(path) WHERE r.path IS NULL ORDER BY m.path');
 let copied=0;
 for(const m of files){
  check(m.ready===1,'incomplete media');
  const etag=await verifyObject(escrow,m);
  if(!await target.head(m.path)){
   const obj=await escrow.get(m.path,{onlyIf:{etagMatches:etag}});
   check(obj?.body,'archive changed');
   if(await target.put(m.path,obj.body,{onlyIf:{etagDoesNotMatch:'*'},sha256:m.sha256,httpMetadata:{contentType:m.mime}}))copied++;
  }
  await verifyObject(target,m);
 }
 return {files:files.length,copied};
}
