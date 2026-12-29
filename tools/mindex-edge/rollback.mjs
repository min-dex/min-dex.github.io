// Trusted offline coordinator. No public endpoint or credential lookup.
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {isDeepStrictEqual as same} from 'node:util';
import {verifyObject,publishMedia} from './rollback-media.mjs';
export {uploadForRollback} from './rollback-media.mjs';
import {api} from './api.mjs';
import {readFile} from 'node:fs/promises';

const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const hash=b=>createHash('sha256').update(b).digest('hex');
const tracked="kind IN ('worship','praise','bulletin','schedule','template')";
const key=x=>x.kind+':'+x.id;
const rows=async(db,sql,...args)=>(await db.prepare(sql).bind(...args).all()).results;
const heads=db=>rows(db,'SELECT kind,id,revision FROM heads WHERE '+tracked+' ORDER BY kind,id');

// One irreversible checkpoint per isolated replica. Start with writers paused.
// Triggers cover every revision in the same transaction, including failed CAS retries.
export async function beginRollbackWindow(db){
 const journal=await readFile(new URL('worship-replay.sql',import.meta.url),'utf8');
 const sql=[journal.trim(),
  'CREATE TABLE reverse_window (id INTEGER PRIMARY KEY CHECK(id=1), sealed INTEGER NOT NULL)',
  'INSERT INTO reverse_window VALUES(1,0)',
  // Preserve the pre-cutover manifest even if a client tries to remove both
  // a file and its row. New uploads have a separate recovery journal.
  ...['DELETE','UPDATE'].map(op=>`CREATE TRIGGER reverse_media_base_${op} BEFORE ${op} ON media_objects
   WHEN NOT EXISTS(SELECT 1 FROM reverse_media WHERE path=OLD.path)
   BEGIN SELECT RAISE(ABORT,'protected baseline media'); END`),
  'CREATE TABLE reverse_base AS SELECT kind,id,revision FROM heads WHERE '+tracked,
  'CREATE TABLE reverse_events (seq INTEGER PRIMARY KEY,kind TEXT,id TEXT,revision INTEGER,request_id TEXT,sha256 TEXT,UNIQUE(kind,id,revision))',
  'CREATE TABLE reverse_media (path TEXT PRIMARY KEY,bytes INTEGER NOT NULL,sha256 TEXT NOT NULL,mime TEXT NOT NULL,ready INTEGER NOT NULL)',
  ...['INSERT','UPDATE'].map(op=>`CREATE TRIGGER reverse_intent_${op} AFTER ${op} ON heads
   WHEN NEW.kind='worship' AND NOT EXISTS(
    SELECT 1 FROM worship_replay w JOIN revisions r USING(id,revision,request_id)
    WHERE r.kind='worship' AND w.id=NEW.id AND w.revision=NEW.revision)
   BEGIN SELECT RAISE(ABORT,'missing worship intent'); END`),
  // A successful write outside the replay set would silently disappear on rollback.
  ...['INSERT','UPDATE'].map(op=>`CREATE TRIGGER reverse_scope_${op} BEFORE ${op} ON heads
   WHEN NOT (NEW.${tracked}) BEGIN SELECT RAISE(ABORT,'unsupported rollback scope'); END`),
  `CREATE TRIGGER reverse_scope_revision BEFORE INSERT ON revisions
   WHEN NOT (NEW.${tracked}) BEGIN SELECT RAISE(ABORT,'unsupported rollback scope'); END`,
  "CREATE TRIGGER reverse_no_delete BEFORE DELETE ON heads BEGIN SELECT RAISE(ABORT,'unsupported rollback deletion'); END",
  "CREATE TRIGGER reverse_track AFTER INSERT ON revisions WHEN NEW.kind IN ('worship','praise','bulletin','schedule','template') BEGIN SELECT CASE WHEN (SELECT sealed FROM reverse_window WHERE id=1) IS NOT 0 THEN RAISE(ABORT,'reverse window closed') END; INSERT INTO reverse_events(kind,id,revision,request_id,sha256) VALUES(NEW.kind,NEW.id,NEW.revision,NEW.request_id,NEW.sha256); END"];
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

async function plan(db){
 const base=await rows(db,'SELECT * FROM reverse_base');
 const initial=new Map(base.map(v=>[key(v),v.revision]));
 const cursor=new Map(initial);
 const events=await rows(db,'SELECT * FROM reverse_events ORDER BY seq');
 const store=api({APP:db});
 for(const [i,e] of events.entries()){
  const k=key(e),n=cursor.get(k)??0;
  check(e.seq===i+1 && e.revision===n+1,'missing revision');
  cursor.set(k,e.revision);
  if(e.kind==='worship' && n){
   const baseRevision=initial.get(k);
   if(baseRevision===1 && (await store.read('worship',e.id,1)).body.service.save_revision===0)e.offset=1;
  }
  const r=await db.prepare('SELECT request_id,sha256 FROM revisions WHERE kind=? AND id=? AND revision=?')
   .bind(e.kind,e.id,e.revision).first();
  check(r?.request_id===e.request_id&&r.sha256===e.sha256,'receipt mismatch');
  const {body}=await store.read(e.kind,e.id,e.revision);
  check(body && Number(body.revision)===e.revision,'invalid document or unsupported deletion');
  if(e.kind==='worship'){
   const intent=await db.prepare('SELECT sha256,hex(payload) packed FROM worship_replay WHERE id=? AND revision=? AND request_id=?')
    .bind(e.id,e.revision,e.request_id).first();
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
 const {kind,id,revision:n,request_id:requestId}=e;
 const one=async(q,...args)=>(await db.query(q,args)).rows[0];
 const current=async()=>kind==='worship'?(await one('SELECT public.get_worship_service_v1($1) AS doc',id)).doc:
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
 check(v===n-1 && (v||!before),'source revision conflict');
 const {body}=await store.read(kind,id,n);
 if(kind==='worship'){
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
 check(await match(await current(),n),'restore readback mismatch');
 return true;
}

// Call after draining writers. Target storage must implement R2 get and conditional put.
// Media is create-only, verified before publishing database references. Retries reuse exact bytes.
export async function rollback({APP,VIDEO,pg,target}){
 const media=await rows(APP,'SELECT * FROM reverse_media ORDER BY path');
 for(const m of media)if(!m.ready){
  await verifyObject(VIDEO,m);
  await publishMedia(APP,m);
 }
 await APP.prepare('UPDATE reverse_window SET sealed=1 WHERE NOT EXISTS(SELECT 1 FROM reverse_media WHERE ready=0)').run();
 check(await APP.prepare('SELECT sealed FROM reverse_window').first('sealed')===1,'pending uploads');
 const {events,store}=await plan(APP);
 const files=await rows(APP,'SELECT * FROM reverse_media ORDER BY path');
 check(!await APP.prepare('SELECT 1 FROM reverse_media r LEFT JOIN media_objects m USING(path) WHERE m.sha256 IS NOT r.sha256 OR m.mime IS NOT r.mime LIMIT 1').first(),'media metadata mismatch');
 await inventory(APP,VIDEO,files);
 let applied=0,copied=0;
 for(const m of files){
  const etag=await verifyObject(VIDEO,m);
  if(!await target.head(m.path)){
   const source=await VIDEO.get(m.path,{onlyIf:{etagMatches:etag}});
   check(source?.body,'media changed');
   if(await target.put(m.path,source.body,{onlyIf:{etagDoesNotMatch:'*'},sha256:m.sha256,httpMetadata:{contentType:m.mime}}))copied++;
  }
  await verifyObject(target,m);
 }
 await pg.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
 try{
  for(const e of events)if(await apply(pg,store,e))applied++;
  await pg.query('COMMIT');
 }catch(error){await pg.query('ROLLBACK');throw error}
 return {events:events.length,applied,files:files.length,copied};
}

// Inject an already authorized Storage bucket. No service keys or login in this module.
// Missing is the only error treated as absence. Never upsert, even on a lost response.
export function storageTarget(bucket){
 const get=async path=>{
  const {data,error}=await bucket.download(path);
  if(error){
   if(Number(error.statusCode??error.status)===404)return null;
   throw Error('storage read failed');
  }
  return {size:data.size,httpMetadata:{contentType:data.type},body:data.stream()};
 };
 return {get,async head(path){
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
}
