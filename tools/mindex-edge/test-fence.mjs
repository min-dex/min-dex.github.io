import {decodeExport,importExport} from './editor-import.mjs';
import {mkdtemp,writeFile,unlink,rmdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {applyEditorPage,syncUntilFrozen} from './sync-source.mjs';
import gateway from './device-access.mjs';
import {browserCheck} from './fence-browser.mjs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {api} from './api.mjs';
import bridge from './bridge.mjs';
import {drain,mirrorRevision} from './drain.mjs';
import {finishMediaReplay,uploadForRollback,editorRollback,beginRollbackWindow,rollback} from './rollback.mjs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {randomUUID,createHash} from 'node:crypto';
import {openWorshipTestDb} from '../../tests/helpers/worship-test-db.mjs';
import {seedWorship} from './worship-fixture.mjs';
const db=await openWorshipTestDb({requirePostgres:true});
const one=async(q,args=[],client=db)=>Object.values((await client.query(q,args)).rows[0])[0];
const sid=randomUUID();
let remote;
const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'isolated',modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}',compatibilityDate:'2026-03-01',d1Databases:['APP'],r2Buckets:['VIDEO','TARGET','LEGACY']}]}));
try{
 await seedWorship({db,scalar:one,sid,section:randomUUID(),element:randomUUID(),slide:randomUUID(),song:randomUUID(),version:randomUUID()});
 await db.exec(`create schema storage; create table storage.objects(bucket_id text,name text);
 create table if not exists public.mindex_sunday_calendar(id uuid primary key,date date,notes text,children_prayer text,youth_prayer text,youth_offering_prayer text,young_adult_prayer text);
 alter table mindex_sunday_calendar add column note text,add column church_schedule text,add column nursery_prayer text,add column preacher text,add column liturgical_color text,add column first_reading text,add column psalm text,add column second_reading text,add column gospel text;
 alter table mindex_scriptures add column title text,add column book_code text,add column book text,add column reference text,add column translation text,add column text text,add column memo text;
 create schema mindex_state_private;create table mindex_state_private.entries(owner_hash text,scope text,key text,value text,revision bigint,request_id uuid,request_digest text,updated_at timestamptz default now(),primary key(owner_hash,scope,key));
 `);
 for(const f of ['2026-09-23-bulletin-content-layout','2026-10-24-single-song-store-candidate','2026-10-16-bulletin-templates','2026-12-05-bulletin-monthly-schedule'])
  await db.exec(await readFile('../../migrations/'+f+'.sql','utf8'));
 const lifecycle=(await readFile('../../migrations/2026-10-25-single-song-4444-resume.sql','utf8')).replaceAll('mindex_atomic.','mindex_atomic_lab.');
 const part=(start,end)=>lifecycle.slice(lifecycle.indexOf(start),lifecycle.indexOf(end,lifecycle.indexOf(start)));
 await db.exec(`alter table mindex_single_song.records drop constraint records_id_check;
  alter table mindex_single_song.records add constraint records_id_check check(id ~ '^SONG-(CONT|CHLD)-[0-9]{4}-[0-9]{4}$');
  alter table mindex_worship_elements add column if not exists praise_record_id text;
  ${part('create table mindex_single_song.issued_ids','alter table mindex_single_song.issued_ids enable')}
  ${part('create function mindex_single_song.history_references','revoke all on function mindex_single_song.history_references')}
  ${part('create function public.mutate_single_praise_v1','alter function public.mutate_single_praise_v1')}`);
 const cal=randomUUID();
 await db.query("insert into mindex_sunday_calendar(id,date,youth_prayer) values($1,'2026-12-13','A')",[cal]);
 // App startup also creates upcoming services. Replay them against the same service types.
 await db.exec(`insert into mindex_worship_service_types values
 ('youth'),('wednesday'),('friday'),('sunday-first'),('sunday-second'),('sunday-main'),
 ('children'),('nursery'),('young-adult'),('sunday-afternoon')`);
 await db.exec((await readFile('../../migrations/2026-10-18-department-assignee-links.sql','utf8')).replaceAll('mindex_atomic.','mindex_atomic_lab.'));
 const scriptureId=randomUUID();
 await db.query("insert into mindex_scriptures(id,title) values($1,'initial')",[scriptureId]);
 const token='a'.repeat(64),digest=x=>createHash('sha256').update(x).digest('hex'),owner=digest(token);
 const old={owner_hash:owner,scope:'device',key:'mindex.atomic.pending.v2:demo',revision:7,value:'old',request_id:randomUUID()};
 await db.query('insert into mindex_state_private.entries(owner_hash,scope,key,value,revision,request_id) values($1,$2,$3,$4,$5,$6)',[owner,'device',old.key,old.value,old.revision,old.request_id]);
 await db.exec(`create table mindex_reference_links(id uuid primary key,title text,url text,group_name text,sort_order int,is_active boolean);
 create table mindex_worship_import_sources(id uuid primary key,raw_payload jsonb,updated_at timestamptz default now());
 alter table mindex_worship_service_types add display_name text default 'test',add short_name text default '',add group_key text default 'public',add sort_order int default 0,add default_output_context text default 'auto',add chromakey_enabled boolean default false,add config jsonb default '{}';`);
 await db.query('insert into mindex_worship_import_sources(id,raw_payload) values($1,$2)',[sid,{service:{leader:'old',keep:true}}]);
 await db.exec(await readFile('legacy-fence.sql','utf8'));
 await db.exec(`create schema mindex_remote_private;
 create table mindex_remote_private.outputs(seen_at timestamptz);
 create table mindex_remote_private.admin_links(id uuid);
 create table mindex_remote_private.guest_links(id uuid);
 create table mindex_remote_private.admin_sessions(id uuid);
 create table mindex_remote_private.codes(id uuid);
 create schema mindex_monitor_private;
 create table mindex_monitor_private.sessions(kind text,last_seen timestamptz,status jsonb);`);
 await db.exec(await readFile('remote-fence.sql','utf8'));
 const freeze="update mindex_cutover.control set frozen=true where singleton";
 await db.query('insert into mindex_remote_private.outputs values(now())');
 await assert.rejects(db.query(freeze),/MINDEX_ACTIVE_OUTPUT/);
 await db.query('delete from mindex_remote_private.outputs');
 await db.query("insert into mindex_monitor_private.sessions values('reporter',now(),jsonb_build_object('output',true))");
 await assert.rejects(db.query(freeze),/MINDEX_ACTIVE_OUTPUT/);
 await db.query('delete from mindex_monitor_private.sessions');
 assert.equal(await one('select frozen from mindex_cutover.control'),false);
 if(process.argv.includes('--remote-lab'))remote=await (await import('./test-remote-fence.mjs')).remoteFence();
 const APP=remote?.APP??await mf.getD1Database('APP','isolated');
 const VIDEO=await mf.getR2Bucket('VIDEO','isolated'),target=await mf.getR2Bucket('TARGET','isolated');
 await APP.batch((await readFile('app.sql','utf8')).split(';').filter(x=>x.trim()).map(x=>APP.prepare(x)));
 const read=()=>one('select public.get_worship_service_v1($1)',[sid]);
 async function sync(){
  const body=await read();
  await mirrorRevision(APP,{kind:'worship',id:sid,revision:Number(body.revision),body,label:body.service.title});
  return true;
 }
 await sync();
 await db.query('update mindex_state_private.entries set value=value where owner_hash=$1',[owner]);
 await db.query("insert into mindex_bulletin_monthly_schedules(month,events) values('2026-12','before')");
 const exportSQL=await readFile('export-dirty.sql','utf8');
 const page=async()=> (await db.query(exportSQL)).rows.map(r=>r.mindex_change_v1);
 await db.query("update mindex_worship_import_sources set raw_payload=jsonb_set(raw_payload,'{service,keep}','true')");
 await db.query("update mindex_worship_service_types set config=config where id='fixture'");
 await db.query("insert into mindex_reference_links(id,title) values($1,'gone')",[sid]);
 await db.query("delete from mindex_reference_links where id=$1",[sid]);
 const directPage=(await page()).filter(line=>['public.mindex_reference_links','public.mindex_worship_service_types','public.mindex_worship_import_sources'].includes(JSON.parse(Buffer.from(line,'base64')).r));
 assert.equal(directPage.length,3);
 await db.exec(await applyEditorPage(APP,directPage));
 const first=await page();
 assert.equal(first.length,2);
 await assert.rejects(applyEditorPage(APP,[...first,...first]),/duplicate/);
 const ack=await applyEditorPage(APP,first);
 await db.query("update mindex_bulletin_monthly_schedules set events='during' where month='2026-12'");
 await db.exec(ack);
 assert.equal(await one('select count(*)::int from mindex_cutover.dirty'),1);
 // A large service should cross the editor once, even if every section changed.
 await db.query("insert into mindex_cutover.dirty select 'public.mindex_worship_sections',jsonb_build_object('id',gen_random_uuid(),'service_id',$1::text),gen_random_uuid() from generate_series(1,300)",[sid]);
 const grouped=await page();
 assert.equal(grouped.length,2);
 const worship=grouped.find(x=>JSON.parse(Buffer.from(x,'base64')).sid===sid);
 assert.equal(JSON.parse(Buffer.from(worship,'base64')).stamps.length,300);
 assert.deepEqual(decodeExport(JSON.stringify([{mindex_change_v1:worship}])),[worship]);
 assert.throws(()=>decodeExport('wrong_header'),/header/);
 const dir=await mkdtemp(tmpdir()+'/editor-');
 const input=dir+'/private.csv',out=dir+'/ack.sql';
 let groupedAck;
 try{
  await writeFile(input,'\uFEFF"mindex_change_v1"\r\n"'+worship+'"\r\n',{mode:0o600});
  assert.equal(await importExport(APP,input,out),1);
  groupedAck=await readFile(out,'utf8');
  assert(!groupedAck.includes(sid));
 }finally{
  for(const path of [input,out])await unlink(path).catch(()=>{});
  await rmdir(dir);
 }
 await db.query("update mindex_cutover.dirty set stamp=gen_random_uuid() where stamp=(select stamp from mindex_cutover.dirty where relation_name='public.mindex_worship_sections' limit 1)");
 await db.exec(groupedAck);
 assert.equal(await one('select count(*)::int from mindex_cutover.dirty'),2);
 await db.exec(await applyEditorPage(APP,[worship]));
 assert.equal(await one('select count(*)::int from mindex_cutover.dirty'),2);
 await db.exec(await applyEditorPage(APP,(await page()).filter(x=>JSON.parse(Buffer.from(x,'base64')).sid===sid)));
 console.log('PASS 300 change markers grouped once, stale and repeated acknowledgements preserve newer edits');
 const running=syncUntilFrozen(db,APP,{interval:20,signal:AbortSignal.timeout(remote?90000:12000)});
 running.catch(()=>{});
 const a=await db.connect(),b=await db.connect();
 const update="update mindex_cutover.control set frozen=true where singleton";
 const save="select public.save_worship_service_v1($1)";
 const req={protocolVersion:1,serviceId:sid,requestId:randomUUID(),expectedRevision:'1',metadataPatch:{title:'legacy committed'},document:{sourceText:'draft'}};
 await a.query('begin');await a.query('set local role anon');
 assert.equal((await one(save,[req],a)).committedRevision,'2');
 let locked=false;
 const barrier=b.query(update).then(()=>locked=true);
 await new Promise(r=>setTimeout(r,120));
 assert.equal(locked,false);
 await a.query('commit'); await barrier;
 for(const rel of ['mindex_remote_private.outputs','mindex_remote_private.admin_links','mindex_remote_private.guest_links',
  'mindex_remote_private.admin_sessions','mindex_remote_private.codes','mindex_monitor_private.sessions'])
  await assert.rejects(db.query('insert into '+rel+' default values'),/MINDEX_UPDATE_REQUIRED/);
 console.log('PASS active output abort, legacy session fence');
 assert.equal(await running,2);
 assert.equal((await api({APP}).read('schedule','2026-12')).body.events,'during');
 assert.equal((await api({APP}).read('worship',sid)).body.service.title,'legacy committed');
 await db.query("insert into mindex_cutover.dirty values('public.mindex_worship_services',jsonb_build_object('id',$1::text),gen_random_uuid())",[sid]);
 const pending={...req,expectedRevision:'2',requestId:randomUUID(),metadataPatch:{title:'pending'}};
 await assert.rejects(db.query(save,[pending]),/MINDEX_UPDATE_REQUIRED/);

 assert.equal((await read()).service.title,'legacy committed');
 for(const q of ["insert into storage.objects values('mindex-worship-media','a')","insert into mindex_state_private.entries values('owner','device','x')","insert into mindex_bulletins(service_id) values('"+sid+"')"])
  await assert.rejects(db.query(q),/MINDEX_UPDATE_REQUIRED/);
 await db.query("insert into storage.objects values('unrelated','a')");
 await assert.rejects(drain(db,async()=>{await sync();throw Error('lost ack')}),/lost ack/);
 const result=await drain(db,async({relation,key})=>{
  assert.equal(relation,'public.mindex_worship_services');assert.equal(key.id,sid);return sync();
 },{requireFrozen:true});
 assert.equal(result.pending,0);
 assert.equal((await api({APP}).importedState(owner,'device'))[0].value,'old');
 const roster=await one('select to_jsonb(c) from mindex_sunday_calendar c where id=$1',[cal]);
 await api({APP}).save({kind:'calendar',id:cal,expected:0,requestId:randomUUID(),device:'seed',label:'mindex_sunday_calendar',sortKey:roster.date,body:roster});
 for(const [name,kind,id] of [['mindex_worship_import_sources','archive',sid],['mindex_worship_service_types','template','fixture']]){
  await assert.rejects(db.query('update '+name+' set id=id where id=$1',[id]),/MINDEX_UPDATE_REQUIRED/);
  const body=await one('select to_jsonb(t) from '+name+' t where id=$1',[id]);
  await api({APP}).save({kind,id,expected:0,requestId:randomUUID(),device:'seed',label:name,body});
 }
 await assert.rejects(db.query('insert into mindex_reference_links(id) values($1)',[sid]),/MINDEX_UPDATE_REQUIRED/);
 await beginRollbackWindow(APP);
 const API=api({APP,ROLLBACK_CAPTURE:'1',worshipReplay:true});
 const blockedRequest=new Request('https://local.invalid/rest/v1/rpc/save_worship_service_v1',{method:'POST',headers:{'x-device':owner},body:'{}'});
 assert.equal((await bridge.fetch(blockedRequest,{API,requireDevice:true})).status,403);
 const bibleRecord=JSON.stringify(await one('select to_jsonb(t) from mindex_scriptures t where id=$1',[scriptureId]));
 await APP.prepare("INSERT INTO import_catalog VALUES('mindex_scriptures',?,?,?)").bind(scriptureId,digest(bibleRecord),gzipSync(bibleRecord)).run();
 const env={API,DIRECT:APP,APP_ORIGIN:'https://fixture.invalid'};
 for(const name of ['mindex_reference_links','mindex_worship_import_sources','mindex_worship_service_types']){
  const blocked=await gateway.fetch(new Request(env.APP_ORIGIN+'/rest/v1/'+name,{method:name==='mindex_reference_links'?'DELETE':'PATCH',headers:{origin:env.APP_ORIGIN,'content-type':'application/json'},body:'{}'}),env);
  assert.equal((await blocked.json()).code,'MINDEX_UPDATE_REQUIRED');
 }
 const call=(name,p,who=token)=>gateway.fetch(new Request(env.APP_ORIGIN+'/rest/v1/rpc/'+name,{method:'POST',
  headers:{'x-mindex-write':'1','content-type':'application/json',origin:env.APP_ORIGIN,...(who===null?{}:{'x-mindex-device':who})},body:JSON.stringify(p)}),env);
 const rpc=async(name,p)=>(await call(name,p)).json();
 const write=req=>rpc('save_worship_service_v1',{req});
 const readOp='get_worship_service_v1';
 assert.equal((await call(readOp,{sid},null)).status,200);
 assert.equal((await call('mindex_state_read_v1',{p_scope:'device'},null)).status,401);
 const other='b'.repeat(64);
 assert.deepEqual(await (await call('mindex_state_read_v1',{p_scope:'device',p_token:other},other)).json(),[]);
 assert.equal((await call('mindex_remote_admin',{})).status,404);
 const prepare={p_token:token,p_pending_key:old.key,p_pending_revision:'7',p_pending_id:randomUUID(),
  p_pending_value:JSON.stringify({request:{serviceId:sid}}),p_latest_key:'mindex.worshipRecoverySnapshot.latest.v1.'+sid,
  p_latest_value:JSON.stringify({serviceId:sid,content:'PENDING'}),p_latest_revision:'0',p_latest_id:randomUUID()};
 const prepared=await rpc('mindex_worship_snapshot_prepare_v1',prepare);
 assert.equal(prepared.prepare?.revision,'8');
 assert.deepEqual(await rpc('mindex_worship_snapshot_prepare_v1',prepare),prepared);
 assert.equal((await call('mindex_state_read_v1',{p_token:'b'.repeat(64),p_scope:'device'})).status,403);
 const own=await rpc('mindex_state_read_v1',{p_token:token,p_scope:'device'});
 assert.equal(own.find(x=>x.key===old.key).value,prepare.p_pending_value);
 assert.deepEqual(await (await call('mindex_state_read_v1',{p_scope:'device',p_token:other},other)).json(),[]);
 const next={...pending,requestId:randomUUID(),metadataPatch:{title:'D1 saved'}};
 for(const [slides,message] of [[[{}],'INVALID_DOCUMENT_SLIDE_ID'],[[{id:'x'},{id:'x'}],'DUPLICATE_DOCUMENT_SLIDE'],[[{id:'x',elementId:'bad'}],'DOCUMENT_ELEMENT_OWNERSHIP']]){
  assert.equal((await write({...next,document:{sourceText:'draft',slides}})).message,message);
  assert.equal(await API.revision('worship',sid),2);
 }
 assert.equal((await (await call('save_worship_service_v1',{req:next},null)).json()).committedRevision,'3');
 assert.equal((await write(next)).replayed,true);
 assert.equal((await write(pending)).message,'REVISION_CONFLICT');
 assert.equal((await API.drafts(owner,'worship',sid)).length,1);
 assert.equal((await API.drafts(digest('b'.repeat(64)),'worship',sid)).length,0);
 assert.equal((await API.drafts('preview','worship',sid)).length,0);
 assert.equal((await read()).revision,'2');
 if(process.argv.includes('--browser'))await browserCheck(sid,env);
 assert.equal((await call(readOp,{sid},other)).status,200);
 const serviceId=randomUUID(),section=randomUUID(),element=randomUUID();
 const create={protocolVersion:1,serviceId,serviceDate:roster.date,serviceTypeId:'youth',requestId:randomUUID(),
  metadataPatch:{title:'linked'},sections:[{id:section,patch:{title:'대표기도'}}],
  elements:[{id:element,sectionId:section,patch:{person:'A',source_ref:{label:'대표기도'}}}],document:{sourceText:'roster'}};
 const created=await rpc('create_worship_service_v1',{req:create});
 assert.equal(created.committedRevision,'1',created.message);
 const editField=(name,id,body)=>gateway.fetch(new Request(env.APP_ORIGIN+'/rest/v1/'+name+'?id=eq.'+id,{method:'PATCH',headers:{origin:env.APP_ORIGIN,'x-mindex-write':'1','content-type':'application/json'},body:JSON.stringify(body)}),env);
 const getField=async(name,id)=>await (await gateway.fetch(new Request(env.APP_ORIGIN+'/rest/v1/'+name+'?id=eq.'+id,{headers:{origin:env.APP_ORIGIN}}),env)).json();
 assert.equal((await editField('mindex_sunday_calendar',cal,{youth_prayer:'blocked'})).status,400);
 assert.equal((await editField('mindex_sunday_calendar',cal,{note:'test'})).status,200);
 const editScripture={title:'edited',book_code:null,book:'',reference:'test',translation:'',text:'fixture',memo:null};
 assert.equal((await editField('mindex_scriptures',scriptureId,editScripture)).status,200);
 assert.equal((await getField('mindex_scriptures',scriptureId))[0].title,'edited');
 assert.equal((await editField('mindex_scriptures',scriptureId,{...editScripture,id:cal})).status,400);
 const linked={calendarId:cal,requestId:randomUUID(),expected:'A',value:'B',field:'youth_prayer',requests:[
  {protocolVersion:1,requestId:randomUUID(),serviceId,expectedRevision:'1',elementPatches:[{id:element,patch:{person:'B'}}],document:{sourceText:'after'}}]};
 const change=()=>rpc('save_calendar_assignee_v1',{req:linked});
 const changed=await change();
 const updatedCalendar=(await getField('mindex_sunday_calendar',cal))[0];
 assert.equal(updatedCalendar.note,'test');
 assert.equal(changed.calendar.note,'test');
 assert.equal(updatedCalendar.youth_prayer,'B');
 assert.equal(changed.calendar?.youth_prayer,'B',changed.message);
 assert.equal((await change()).replayed,true);
 const retired=randomUUID();
 const temporary={...create,serviceId:retired,serviceTypeId:'fixture',requestId:randomUUID(),sections:[],elements:[]};
 assert.equal((await rpc('create_worship_service_v1',{req:temporary})).committedRevision,'1');
 await API.save({kind:'bulletin',id:retired,expected:0,requestId:randomUUID(),device:owner,label:'',body:{service_id:retired,revision:1,content:{test:true},layout:{}}});
 const drop={serviceId:retired,requestId:randomUUID(),protocolVersion:1,expectedRevision:'1',confirmDelete:true};
 const remove=()=>rpc('delete_worship_service_v1',{req:drop});
 const removed=await remove();
 assert.equal(removed.deleted,true,removed.message);
 assert.equal((await remove()).replayed,true);
 await db.exec("create function pause_replay() returns trigger language plpgsql as $$begin raise exception 'crash';end$$; create trigger pause_replay before update on mindex_worship_services for each row execute function pause_replay()");
 const legacy=await mf.getR2Bucket('LEGACY','isolated');
 const mutate=req=>rpc('mutate_single_praise_v1',{req:{protocolVersion:1,requestId:randomUUID(),...req}});
 const emptySong={operation:'create',prefix:'ccm',metadata:{title:'fixture'},content:{forms:[]}};
 const firstTrack=await mutate(emptySong);
 assert.equal(firstTrack.id,'SONG-CONT-0001-0001',firstTrack.message);
 const secondTrack=await mutate({...emptySong,baseId:firstTrack.id,expectedRevisions:{[firstTrack.id]:1}});
 assert.equal(secondTrack.id,'SONG-CONT-0001-0002',secondTrack.message);
 const deleted=await mutate({operation:'delete',id:secondTrack.id,expectedRevisions:{[firstTrack.id]:2,[secondTrack.id]:1}});
 assert.deepEqual(deleted.deleted,[secondTrack.id],deleted.message);
 const mediaPath='services/test/after.mp4';
 const copyMedia=()=>finishMediaReplay({APP,escrow:target,target:{
  get:path=>legacy.get(path),head:path=>legacy.head(path),
  async put(path,bytes,options){
   await db.query("insert into storage.objects values('mindex-worship-media',$1)",[path]);
   return legacy.put(path,bytes,options);
  }
 }});
 await uploadForRollback(APP,VIDEO,mediaPath,Buffer.from('after'),'video/mp4');
 await assert.rejects(copyMedia(),/journal not sealed/);
 const restore=()=>rollback({APP,VIDEO,target,pg:db,legacyFence:true});
 await assert.rejects(restore(),/crash/);
 await assert.rejects(copyMedia(),/MINDEX_UPDATE_REQUIRED/);
 assert.equal(await legacy.head(mediaPath),null);
 assert.equal(await (await target.get(mediaPath)).text(),'after');
 assert.equal(await one('select frozen from mindex_cutover.control'),true);
 assert.equal(await one('select value from mindex_state_private.entries where key=$1',[old.key]),'old');
 const opts={APP,VIDEO,target};
 if(!remote){
  const originalHash=await APP.prepare("SELECT sha256 FROM reverse_groups WHERE scope='calendar'").first('sha256');
  await APP.prepare("UPDATE reverse_groups SET sha256='bad' WHERE scope='calendar'").run();
  await assert.rejects(editorRollback(opts),/group checksum/);
  await APP.prepare("UPDATE reverse_groups SET sha256=? WHERE scope='calendar'").bind(originalHash).run();
 }
 if(!remote&&process.argv.includes('--browser')){
  const last=await APP.prepare('SELECT * FROM reverse_direct ORDER BY seq DESC LIMIT 1').first();
  await APP.prepare('UPDATE reverse_direct_count SET n=n+1').run();
  await assert.rejects(editorRollback(opts),/incomplete direct journal/);
  await APP.prepare('UPDATE reverse_direct_count SET n=?').bind(last.seq).run();
 }
 const script=await editorRollback(opts,{commit:true});
 const client=await db.connect();
 try{
  await assert.rejects(client.query(script),/crash/);
  await client.query('rollback');
  assert.equal(await one('select frozen from mindex_cutover.control'),true);
  assert.equal(await one('select value from mindex_state_private.entries where key=$1',[old.key]),'old');
 }finally{await client.end()}
 await db.exec('drop trigger pause_replay on mindex_worship_services');
 const stale=await db.connect();
 try{
  await stale.query('begin');
  await stale.query("update mindex_cutover.control set frozen=false");
  await stale.query("update mindex_sunday_calendar set notes='concurrent' where id=$1",[cal]);
  await stale.query("update mindex_cutover.control set frozen=true");
  const body=script.slice(script.indexOf('DO $restore$'),script.lastIndexOf('COMMIT;'));
  await assert.rejects(stale.query(body),/linked restore mismatch/);
  await stale.query('rollback');
 }finally{await stale.end()}
 assert.equal(await one('select frozen from mindex_cutover.control'),true);
 assert.equal((await read()).revision,'2');
 await db.exec(await editorRollback(opts));
 assert.equal(await one('select frozen from mindex_cutover.control'),true);
 if(process.argv.includes('--browser')){
  const clash=await db.connect();
  try{
   await clash.query('begin');
   await clash.query("update mindex_cutover.control set frozen=false");
   await clash.query("update mindex_worship_import_sources set raw_payload='{}'");
   await clash.query("update mindex_cutover.control set frozen=true");
   await assert.rejects(clash.query(script.slice(script.indexOf('DO $restore$'),script.lastIndexOf('COMMIT;'))),/direct restore mismatch/);
   await clash.query('rollback');
  }finally{await clash.end()}
  assert.equal(await one('select count(*)::int from mindex_reference_links'),0);
 }
 await db.exec(script);
 if(process.argv.includes('--browser')){
  assert.deepEqual(await one('select raw_payload from mindex_worship_import_sources where id=$1',[sid]),{service:{keep:true,leader:'leader4'}});
  assert.equal(await one("select config->>'test' from mindex_worship_service_types where id='fixture'"),'4');
  assert.equal(await one("select count(*)::int from mindex_reference_links where title in ('link3','link4')"),2);
  assert.equal(await one("select count(*)::int from mindex_reference_links"),2);
  assert.equal(await one("select value::jsonb->>'title' from mindex_state_private.entries where owner_hash='shared' and scope='shared' and key='mindex.bulletin.template.v1:youth-tov'"),'shared-4');
  console.log('PASS shared template, direct restore, delete, conflict, legacy blocks');
 }
 const again=await db.connect();
 try{
  await assert.rejects(again.query(script),/legacy fence not held/);
  await again.query('rollback');
 }finally{await again.end()}
 assert.equal(await one('select value from mindex_state_private.entries where key=$1',[old.key]),prepare.p_pending_value);
 assert.equal(await one('select value from mindex_state_private.entries where key=$1',[prepare.p_latest_key]),prepare.p_latest_value);
 if(process.argv.includes('--browser'))assert.equal(await one("select content->>'note' from mindex_bulletins where service_id=$1",[sid]),'offline-1');
 assert.equal(await one('select note from mindex_sunday_calendar where id=$1',[cal]),'test');
 assert.equal(await one('select title from mindex_scriptures where id=$1',[scriptureId]),'edited');
 assert.equal(await one('select youth_prayer from mindex_sunday_calendar where id=$1',[cal]),'B');
 assert.equal((await one('select public.get_worship_service_v1($1)',[serviceId])).elements[0].person,'B');
 assert.equal(await one('select count(*)::int from mindex_worship_services where id=$1',[retired]),0);
 assert.equal(await one('select count(*)::int from mindex_bulletins where service_id=$1',[retired]),0);
 assert.equal(await one('select count(*)::int from mindex_atomic_lab.tombstones where service_id=$1',[retired]),1);
 console.log('PASS create, linked roster, delete with bulletin, replay');
 const browser=process.argv.includes('--browser');
 assert.equal((await read()).service.title,browser?'app-4':'D1 saved');
 if(browser)assert.equal((await read()).elements.filter(e=>e.title==='추가 순서').length,1);
 if(browser)assert.equal((await read()).service.source_ref.mindexServiceDocument.slides.length,300);
 assert.equal(await one('select frozen from mindex_cutover.control'),false);
 await assert.rejects(db.query(save,[pending]),/REVISION_CONFLICT/);
 pending.expectedRevision=browser?'5':'3';pending.requestId=randomUUID();
 assert.equal((await one(save,[pending])).committedRevision,browser?'6':'4');
 assert.equal((await one(save,[pending])).replayed,true);
 assert.equal((await read()).revision,browser?'6':'4');
 assert.equal(Number(await one('select revision from mindex_single_song.records where id=$1',[firstTrack.id])),3);
 assert.equal(await one('select deleted from mindex_single_song.issued_ids where id=$1',[secondTrack.id]),true);
 assert.deepEqual(await copyMedia(),{files:1,copied:1});
 assert.deepEqual(await copyMedia(),{files:1,copied:0});
 assert.equal(await (await legacy.get(mediaPath)).text(),'after');
 assert.equal(Number(await one("select count(*) from storage.objects where name=$1",[mediaPath])),1);
 console.log('PASS frozen media escrow, restore and retry');
 console.log('PASS in-flight legacy write, barrier, stale client block, unrelated bucket, rollback retry and replay');
}finally{try{await remote?.close()}finally{await mf.dispose();await db.close()}}
