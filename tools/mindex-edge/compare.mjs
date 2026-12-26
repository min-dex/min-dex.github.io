import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {randomUUID as uid} from 'node:crypto';
import assert from 'node:assert/strict';
import {preview} from './preview.mjs';
const {PGlite}=createRequire(import.meta.url)('@electric-sql/pglite');
const db=new PGlite();
const read=path=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');
const migration=file=>read('migrations/'+file+'.sql');
const sql=async(query,...args)=>(await db.query(query,args)).rows;
const app=await preview();
async function rest(path,body,method='POST'){
 const r=await fetch(app.origin+'/rest/v1/'+path,{method,headers:{apikey:'mindex-local-adapter'},body:JSON.stringify(body)});
 const data=await r.json();
 if(!r.ok)throw Error(data.message);
 return data;
}
try{
  await db.exec(`
    create role anon;
    create role authenticated;
    create table public.mindex_worship_service_types(id text primary key);
    create table public.mindex_worship_templates(id uuid primary key);
    create table public.mindex_songs(id uuid primary key);
    create table public.mindex_canonical_songs(id uuid primary key);
    create table public.mindex_song_versions(
      id uuid primary key,
      source_song_id uuid references public.mindex_songs(id),
      canonical_song_id uuid references public.mindex_canonical_songs(id)
    );
    create table public.mindex_version_units(id uuid primary key, version_id uuid references public.mindex_song_versions(id));
    create table public.mindex_scriptures(id uuid primary key);
    create function public.mindex_touch_updated_at() returns trigger language plpgsql as $$
      begin new.updated_at=now(); return new; end $$;
  `);

  const schema = read('scripts/worship-schema.sql');
  await db.exec(schema.slice(
    schema.indexOf('create table if not exists public.mindex_worship_services ('),
    schema.indexOf('-- ── Import review pipeline'),
  ));
  await db.exec(`
    do $legacy$
    declare relation_name text;
    begin
      foreach relation_name in array array[
        'mindex_worship_services',
        'mindex_worship_sections',
        'mindex_worship_elements',
        'mindex_worship_slides'
      ] loop
        execute format('alter table public.%I enable row level security', relation_name);
        execute format('grant select, insert, update, delete on public.%I to anon, authenticated', relation_name);
        execute format('create policy legacy_shared_all on public.%I to anon, authenticated using (true) with check (true)', relation_name);
      end loop;
    end
    $legacy$;
  `);
  await db.exec("insert into public.mindex_worship_service_types values ('fixture')");

  await db.exec(read('migrations/2026-09-22-worship-atomic-additive.sql'));
 await db.exec(migration('2026-10-24-single-song-store-candidate'));
 for(const file of ['2026-09-23-bulletin-content-layout','2026-10-16-bulletin-templates','2026-12-05-bulletin-monthly-schedule']){
  await db.exec(migration(file).split('alter table public.')[0]+'commit;');
 }
 const sid='3'+uid().slice(1);
 const create={serviceId:sid,serviceTypeId:'fixture',serviceDate:'2026-12-20',protocolVersion:1,requestId:uid(),metadataPatch:{title:'a'},sections:[],elements:[],document:{sourceText:''}};
 const save={serviceId:sid,protocolVersion:1,requestId:uid(),expectedRevision:'1',metadataPatch:{title:'b'},sectionPatches:[],elementPatches:[],document:{sourceText:'change'}};
 const pg=async(name,q)=>(await sql('select public.'+name+'($1) as result',q))[0].result;
 const edge=(name,req)=>rest('rpc/'+name,{req});
 function summary({aggregate:a,committedRevision,replayed}){
  return [committedRevision,replayed,a.revision,a.service.id,a.service.title,a.service.source_ref.mindexServiceDocument.sourceText,a.sections,a.elements];
 }
 for(const q of [create,save,save,create]){
  const name=q===create?'create_worship_service_v1':'save_worship_service_v1';
  assert.deepEqual(summary(await edge(name,q)),summary(await pg(name,q)));
 }
 for(const call of [edge,pg])await assert.rejects(call('save_worship_service_v1',{...save,requestId:uid()}),/REVISION_CONFLICT/);
 const racers=await Promise.allSettled(['A','B'].map(title=>edge('save_worship_service_v1',{...save,requestId:uid(),expectedRevision:'2',metadataPatch:{title}})));
 assert.equal(racers.filter(r=>r.status==='fulfilled').length,1);
 assert.equal(racers.find(r=>r.status==='rejected').reason.message,'REVISION_CONFLICT');
 assert.equal((await rest('rpc/get_worship_service_v1',{sid})).revision,'3');
 await assert.rejects(rest('rpc/unknown_operation',{}),/Unavailable local RPC/);
 console.log('PASS local race and unsupported route isolation');
 console.log('PASS worship selected fields, replay after newer update, stale write');
 const song={requestId:uid(),expectedRevision:0,record:{id:'ccm-001',content:{text:'test'},metadata:{title:'A'},revision:0}};
 const name='save_single_praise_record_v1';
 for(const q of [song,song])assert.deepEqual(await edge(name,q),await pg(name,q));
 for(const call of [edge,pg]){
  await assert.rejects(call(name,{...song,requestId:uid()}),/SINGLE_SONG_CONFLICT/);
  await assert.rejects(call(name,{...song,record:{...song.record,content:{text:'B'}}}),/SINGLE_SONG_REQUEST_REUSED/);
 }
 assert.deepEqual(await rest('rpc/get_single_praise_records_v1',{ids:['ccm-001','ccm-001']}),await pg('get_single_praise_records_v1',['ccm-001','ccm-001']));
 console.log('PASS song save, replay, stale write, request reuse, dedup');
 for(const [table,key,value,patch] of [
  ['mindex_bulletins','service_id',{service_id:sid,content:{text:'A'},layout:{}},{content:{text:'B'}}],
  ['mindex_bulletin_templates','template_key',{template_key:'children',department:'children',title:'Dept',effective_from:'2026-12-01',common:{},layout:{}},{common:{name:'B'}}],
  ['mindex_bulletin_monthly_schedules','month',{month:'2026-12',events:'A'},{events:'B'}]
 ]){
  const id=value[key],cols=Object.keys(value),field=Object.keys(patch)[0];
  const projection=cols.map(c=>c==='effective_from'?'effective_from::text':c).join(',')+',revision';
  const path=table+'?select='+cols.join(',')+',revision';
  assert.deepEqual(await rest(path,value),await sql('insert into '+table+'('+cols+') values('+cols.map((_,i)=>'$'+(i+1))+') returning '+projection,...Object.values(value)));
  for(let i=0;i<2;i++)assert.deepEqual(await rest(path+'&'+key+'=eq.'+id+'&revision=eq.1',patch,'PATCH'),await sql('update '+table+' set '+field+'=$1 where '+key+'=$2 and revision=1 returning '+projection,patch[field],id));
  console.log('PASS',table,'insert, update, stale write');
 }
 const editor=()=>rest('rpc/get_bulletin_editor_v1',{service_id:sid});
 const initial=await editor();
 const source=await rest('rpc/get_bulletin_source_delta_v1',{service_id:sid,track_dependencies:true});
 assert.equal(initial.dependencies,source.dependencies);
 const probe=()=>rest('rpc/get_bulletin_source_delta_v1',{service_id:sid,track_dependencies:true,known_dependencies:source.dependencies,known:source.tokens});
 assert.deepEqual((await probe()).changed,{});
 assert.equal(initial.row.revision,2);
 assert.deepEqual(await rest('mindex_bulletins?select=service_id&order=service_id.asc&offset=0&limit=1',undefined,'GET'),[{service_id:sid}]);
 assert.deepEqual(await rest('mindex_bulletins?select=service_id&order=service_id.asc&offset=1&limit=1',undefined,'GET'),[]);
 await rest('mindex_bulletins?service_id=eq.'+sid+'&revision=eq.2',{content:{text:'C'}},'PATCH');
 const updated=await editor();
 assert.equal(updated.row.content.text,'C');
 assert.equal(updated.dependencies,initial.dependencies);
 await rest('mindex_bulletin_monthly_schedules?month=eq.2026-12&revision=eq.2',{events:'C'},'PATCH');
 assert.notEqual((await editor()).dependencies,initial.dependencies);
 assert.equal((await probe()).changed.monthly.events,'C');
 const fullPath='mindex_bulletins?service_id=eq.'+sid+'&revision=eq.3';
 const fullWrites=await Promise.all(['X','Y'].map(text=>rest(fullPath,{content:{text},layout:{text}},'PATCH')));
 assert.deepEqual(fullWrites.map(rows=>rows.length).sort(),[0,1]);
 const winner=fullWrites.flat()[0];
 assert.equal(winner.revision,4);
 assert.equal(winner.content.text,winner.layout.text);
 assert.equal(winner.service_id,sid);
 assert.deepEqual((await editor()).row,winner);
 assert.deepEqual(await rest(fullPath,{content:{text:'stale'},layout:{}},'PATCH'),[]);
 assert.deepEqual((await editor()).row,winner);
 const [partial]=await rest(fullPath.replace('revision=eq.3','revision=eq.4'),{layout:{text:'layout only'}},'PATCH');
 assert.deepEqual(partial.content,winner.content);
 console.log('PASS full bulletin CAS race, stale rejection and partial patch preservation');
 console.log('PASS editor changes reuse source, monthly changes invalidate it');
 await assert.rejects(edge(name,{...song,record:{...song.record,id:'ccm-'+uid()}}),/INVALID_SINGLE_SONG_REQUEST/);
 const stateArgs={p_scope:'device',p_token:'b'.repeat(64)};
 const delta=p_revisions=>rest('rpc/mindex_state_read_delta_v1',{...stateArgs,p_revisions});
 const key='mindex.foo';
 await rest('rpc/mindex_state_write_v1',{...stateArgs,p_key:key,p_revision:'0',p_request_id:uid(),p_value:'test'});
 assert.equal((await delta({}))[0].value,'test');
 assert.deepEqual(await delta({[key]:'1'}),[]);
 await assert.rejects(delta({unknown:'1'}),/STALE_STATE_RESPONSE/);
 await assert.rejects(rest('rpc/get_department_assignee_context_v1',{field_name:'unexpected'}),/INVALID_DEPARTMENT_FIELD/);
 const version=uid();
 const section=uid(),element=uid(),asset={name:'Test Video.mp4',url:'https://example.invalid/test.mp4'};
 await db.exec(migration('2026-12-11-offering-video-search'));
 await sql("insert into public.mindex_worship_sections(id,service_id,title,section_key) values ($1,$2,'test','offering') returning id",section,sid);
 await sql("insert into public.mindex_worship_elements(id,section_id,element_type,asset,source_ref) values ($1,$2,'video',$3,$4) returning id",element,section,asset,{slotKey:'offering.video'});
 await edge('create_worship_service_v1',{...create,serviceId:uid(),requestId:uid(),sections:[{id:section,patch:{section_key:'offering'}}],
  elements:[{id:element,sectionId:section,patch:{element_type:'video',song_version_id:version,asset,source_ref:{slotKey:'offering.video'}}}]});
 const used=id=>rest('mindex_worship_elements?select=id&song_version_id=in.('+id+')&limit=1',undefined,'GET');
 assert.deepEqual(await used(version),[{id:element}]);
 assert.deepEqual(await used(uid()),[]);
 for(const term of ['testvideo','TEST','no-such-song','']){
  const rows=await sql("select title,asset_name,asset_url,service_date::text from public.search_offering_videos_v1($1)",term);
  assert.deepEqual(await rest('rpc/search_offering_videos_v1',{p_query:term}),rows);
 }
 const serviceId=uid(),sectionId=uid(),id=uid();
 await edge('create_worship_service_v1',{...create,serviceId,requestId:uid(),serviceDate:'2100-01-01',serviceTypeId:'children',
  sections:[{id:sectionId,patch:{}}],elements:[{id,sectionId,patch:{person:'old',source_ref:{label:'봉헌기도'}}}]});
 const req={requestId:uid(),calendarId:'test-cal',field:'children_prayer',expected:'old',value:'new',
  requests:[{serviceId,requestId:uid(),expectedRevision:'1',elementPatches:[{id,patch:{person:'new'}}]}]};
 const context=()=>rest('rpc/get_department_assignee_context_v1',{calendar_id:req.calendarId,field_name:req.field});
 await assert.rejects(edge('save_calendar_assignee_v1',{...req,requests:[]}),/DEPARTMENT_SERVICE_SET_CHANGED/);
 assert.equal((await context()).calendar.children_prayer,'old');
 await edge('save_calendar_assignee_v1',req);
 assert.equal((await edge('save_calendar_assignee_v1',req)).replayed,true);
 const linked=await context();
 assert.equal(linked.calendar.children_prayer,'new');
 assert.equal(linked.services[0].elements[0].person,'new');
 console.log('PASS linked assignee and replay');
 console.log('PASS invalid song, state delta, offering video search');
}finally{await app.close();await db.close()}
