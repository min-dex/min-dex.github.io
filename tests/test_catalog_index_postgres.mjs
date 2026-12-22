// Run only with the isolated PostgreSQL harness. No remote database is accepted.
import assert from 'node:assert/strict';
import singleSong from '../mindex.single-song.js';
import fs from 'node:fs/promises';
import {openWorshipTestDb} from './helpers/worship-test-db.mjs';
const sql = path => fs.readFile(new URL('../migrations/'+path, import.meta.url), 'utf8');
const definition = (source,name) => source.match(new RegExp('create function public\\.'+name+'\\([\\s\\S]*?\\$\\$;'))[0];
const db = await openWorshipTestDb({requirePostgres:true});
try {
  await db.exec(`create role anon;create role authenticated;create role unrelated;
    create schema mindex_single_song;
    create table mindex_single_song.records(id text primary key,revision bigint not null,payload jsonb not null,catalog_deleted boolean not null default false);
    create table mindex_single_song.rollout(singleton boolean primary key,phase text,epoch bigint);
    insert into mindex_single_song.rollout values(true,'native',7);
    alter table mindex_single_song.records enable row level security;
    insert into mindex_single_song.records(id,revision,payload) select 'SONG-CONT-'||lpad(i::text,4,'0')||'-0001',1,
      jsonb_build_object('provenance','private fixture','metadata','{}'::jsonb,'content','{"forms":[{"id":"a","lyrics":"first","import_source":"test"},{"id":"b","lyrics":"second"}],"hymn_structure":{"parts":[]}}'::jsonb,'id','SONG-CONT-'||lpad(i::text,4,'0')||'-0001','fixture',repeat('synthetic text ',600))
    from generate_series(1,450) i;
    insert into mindex_single_song.records values ('SONG-CONT-0000-0001',5,
      '{"id":"SONG-CONT-0000-0001","previousIds":["SONG-CONT-0001-0001"]}',true);`);
  const rollout = await sql('2026-10-25-single-song-4444-resume.sql');
  await db.exec(definition(rollout,'get_praise_storage_status_v1').replaceAll('from mindex_single_song.records)', 'from mindex_single_song.records where not catalog_deleted)'));
  await db.exec(definition(rollout,'get_single_praise_catalog_page_v1').replace('where after_id is null or id>after_id','where not catalog_deleted and (after_id is null or id>after_id)'));
  await db.exec(definition(await sql('2026-10-24-single-song-store-candidate.sql'),'get_single_praise_records_v1'));
  await db.exec(`alter function public.get_single_praise_records_v1(text[]) security definer;
    revoke all on function public.get_praise_storage_status_v1(),public.get_single_praise_records_v1(text[]),public.get_single_praise_catalog_page_v1(text,integer,text,text) from public;
    grant execute on function public.get_praise_storage_status_v1(),public.get_single_praise_records_v1(text[]),public.get_single_praise_catalog_page_v1(text,integer,text,text) to anon,authenticated;`);
  const snapshot = () => db.query("select md5(jsonb_agg(to_jsonb(r) order by id)::text) hash from mindex_single_song.records r");
  const attributes = () => db.query("select oid,proowner,proacl,proconfig,provolatile,prosecdef from pg_proc where oid='public.get_praise_storage_status_v1()'::regprocedure");
  const status = async () => (await db.query('select public.get_praise_storage_status_v1() as value')).rows[0].value;
  const index = async s => (await db.query('select public.get_praise_catalog_index_v1($1,$2) as value',[s.epoch,s.manifest])).rows[0].value;
  const migration = await sql('2026-11-06-praise-catalog-index-candidate.sql');
  await db.exec(await sql('2026-11-06-praise-catalog-index-preflight.sql'));
  const before = await status(), attrs = (await attributes()).rows, hash = (await snapshot()).rows;
  await db.exec(migration);
  assert.deepEqual((await attributes()).rows,attrs);
  assert.deepEqual((await snapshot()).rows,hash);
  assert.deepEqual(await status(),{...before,catalogIndex:1});
  await db.exec('set role anon');
  const entries = (await index(before)).entries;
  assert.equal(entries.length,before.recordCount);
  const byId = (await db.query('select public.get_praise_catalog_records_v1($1,$2) as value',[entries.slice(0,200).map(([id])=>id),before.epoch])).rows[0].value;
  const page = (await db.query('select public.get_single_praise_catalog_page_v1(null,200,$1,$2) as value',[before.epoch,before.manifest])).rows[0].value;
  assert.deepEqual(byId,page.records);
  assert.equal(before.recordCount,450);
  const readBatch = async (ids,epoch=before.epoch) => (await db.query('select public.get_praise_catalog_records_v1($1,$2) as value',[ids,epoch])).rows[0].value;
  assert.deepEqual(await readBatch(['SONG-CONT-0000-0001']),[]);
  assert.equal(await readBatch(entries.slice(0,201).map(([id])=>id)),null);
  assert.equal(await readBatch([entries[0][0]],'stale'),null);
  await assert.rejects(db.query('select * from mindex_single_song.records'),/permission denied/);
  await db.exec('reset role;set role unrelated');
  await assert.rejects(index(before),/permission denied/);
  await assert.rejects(readBatch([entries[0][0]]),/permission denied/);
  await db.exec('reset role');
  await db.exec(await sql('2026-12-21-praise-search-rows.sql'));
  const search = async (ids,epoch=before.epoch) => (await db.query('select public.get_praise_catalog_search_v1($1,$2) as value',[ids,epoch])).rows[0].value;
  const sample=entries.slice(0,200).map(e=>e[0]);
  const prior=await search(sample);
  await db.exec(await fs.readFile(new URL('./helpers/praise-catalog-brief.sql',import.meta.url),'utf8'));
  const boot=async ()=>(await db.query('select public.get_praise_catalog_boot_v1() as value')).rows[0].value;
  assert.deepEqual(await boot(),{status:await status(),index:{...await index(before),brief:1}});
  const brief=async (ids,epoch=before.epoch)=>(await db.query('select public.get_praise_catalog_brief_v1($1,$2) as value',[ids,epoch])).rows[0].value;
  const wire=await brief(sample);
  await db.exec(await fs.readFile(new URL('./helpers/praise-catalog-precompute.sql',import.meta.url),'utf8'));
  const cached=async (ids,epoch=before.epoch)=>(await db.query(
    'select public.get_praise_catalog_cached_v1($1,$2) as value',[ids,epoch])).rows[0].value;
  const versions=async()=>Object.fromEntries((await db.query(
    'select id,xmin::text as version from mindex_single_song.brief_cache')).rows.map(r=>[r.id,r.version]));
  const initial=await versions();
  assert.equal(Object.keys(initial).length,entries.length);
  assert.deepEqual(await cached(sample),wire);
  assert.equal(await cached([...sample,entries[200][0]]),null);
  assert.equal(await cached(sample,'stale'),null);
  for (const role of ['anon','authenticated','unrelated']) {
    await db.exec('set role '+role);
    await assert.rejects(cached(sample),/permission denied/);
    await assert.rejects(db.query('select * from mindex_single_song.brief_cache'),/permission denied/);
    await db.exec('reset role');
  }
  const other=await db.connect();
  await db.exec('begin');
  try {
    await db.query('update mindex_single_song.records set revision=revision+1 where id=$1',[sample[0]]);
    assert.deepEqual(await cached(sample),await brief(sample));
    assert.deepEqual((await other.query('select public.get_praise_catalog_cached_v1($1,$2) as v',
      [sample,before.epoch])).rows[0].v,wire);
    await db.query('update mindex_single_song.records set catalog_deleted=true where id=$1',[sample[0]]);
    assert.deepEqual(await cached(sample),wire.slice(1));
    await db.query('update mindex_single_song.records set catalog_deleted=false where id=$1',[sample[0]]);
    assert.deepEqual(await cached(sample),await brief(sample));
    const extra='SONG-CONT-9999-0001';
    await db.query('insert into mindex_single_song.records(id,revision,payload) values($1,1,$2)',[extra,{}]);
    assert.equal((await cached([extra]))[0][0],extra);
    await db.query('delete from mindex_single_song.records where id=$1',[extra]);
    assert.deepEqual(await cached([extra]),[]);
  } finally { await db.exec('rollback'); }
  assert.deepEqual(await versions(),initial);
  assert.deepEqual(await cached(sample),wire);
  await db.exec('update mindex_single_song.records set revision=revision');
  assert.deepEqual(await versions(),initial);
  assert.deepEqual(wire.map(r=>r[0]),sample);
  assert.ok(wire.every(r=>r.length===9 && r[2].length===8 && r[6].length===8));
  assert.doesNotMatch(JSON.stringify(wire),/private fixture|import_source|hymn_structure|synthetic text/);
  const client={rpc:async(name,args)=>{
    if(name==='get_praise_storage_status_v1')return {data:await status()};
    if(name==='get_praise_catalog_index_v1')return {data:(await boot()).index};
    assert.equal(name,'get_praise_catalog_brief_v1');
    return {data:await brief(args.ids,args.expected_epoch)};
  }};
  const {records:light}=await singleSong.loadActivation(client,{searchOnly:true});
  assert.deepEqual(light.map(r=>r.id),entries.map(e=>e[0]));
  assert.ok(light.every(r=>r.searchOnly && !r.fixture && !r.provenance && !r.content.hymn_structure));
  assert.deepEqual(light[0].content.forms.map(p=>[p.id,p.lyrics]),[['a','first'],['b','second']]);
  assert.throws(()=>singleSong.recordForWrite(light[0]),/FULL_SONG_REQUIRED/);
  assert.equal(await brief([...sample,entries[200][0]]),null);
  assert.equal(await brief(sample,'stale'),null);
  assert.deepEqual(await brief(['SONG-CONT-0000-0001']),[]);
  await db.exec('set role anon');
  await assert.rejects(boot(),/permission denied/);
  await assert.rejects(brief(sample),/permission denied/);
  await db.exec('reset role');
  const optimize=await sql('2026-12-22-praise-search-projection.sql');
  const restore=await sql('2026-12-22-praise-search-projection-rollback.sql');
  await db.exec(optimize);
  assert.deepEqual(await search(sample),prior);
  await db.exec(restore);
  assert.deepEqual(await search(sample),prior);
  await db.exec(optimize);
  const searchAttrs=async()=> (await db.query("select oid,proacl,proowner,proconfig,prosecdef,md5(prosrc) from pg_proc where oid='public.get_praise_catalog_search_v1(text[],text)'::regprocedure")).rows;
  const prev=await searchAttrs();
  await db.exec(await sql('2026-12-22-praise-search-precompute.sql'));
  assert.deepEqual(await searchAttrs(),[{...prev[0],md5:'9b0cd2daa5e7e6cfd72b60fa6ab4f5a3'}]);
  for(const role of ['anon','authenticated','unrelated']){
    await db.exec('set role '+role);
    if(role!=='unrelated') assert.deepEqual(await search(sample),prior);
    else await assert.rejects(search(sample),/permission denied/);
    await assert.rejects(db.query('select * from mindex_single_song.search61'),/permission denied/);
    await db.exec('reset role');
  }
  await db.exec('begin');
  try {
    await db.query("update mindex_single_song.records set revision=revision+1 where id=$1",[sample[0]]);
    assert.equal((await search(sample))[0].revision,2);
    await db.query("update mindex_single_song.records set catalog_deleted=true where id=$1",[sample[0]]);
    assert.deepEqual(await search(sample),prior.slice(1));
    await db.query("update mindex_single_song.records set catalog_deleted=false where id=$1",[sample[0]]);
    assert.equal((await search(sample)).length,200);
    await db.query("delete from mindex_single_song.records where id=$1",[sample[0]]);
    assert.deepEqual(await search(sample),prior.slice(1));
    await db.exec("update mindex_single_song.rollout set phase='maintenance'");
    assert.equal(await search(sample),null);
  } finally {await db.exec('rollback');}
  assert.deepEqual(await search(sample),prior);
  const oldIndex=await index(before);
  await db.exec(await sql('2026-12-22-praise-search-columns.sql'));
  const columns=async(ids,epoch=before.epoch)=>(await db.query(
    'select public.get_praise_catalog_columns_v1($1,$2) as value',[ids,epoch])).rows[0].value;
  assert.deepEqual(await index(before),{...oldIndex,searchColumns:1});
  assert.equal(await columns([...sample,entries[200][0]]),null);
  assert.equal(await columns(sample,'stale'),null);
  const columnClient=()=>({rpc:async(name,args)=>{
    if(name==='get_praise_storage_status_v1')return {data:await status()};
    if(name==='get_praise_catalog_index_v1')return {data:await index(await status())};
    assert.equal(name,'get_praise_catalog_columns_v1');
    return {data:await columns(args.ids,args.expected_epoch)};
  }});
  const fullSearch=async()=> (await Promise.all([0,200,400].map(start=>
    search(entries.slice(start,start+200).map(e=>e[0]))))).flat();
  const baseline=await fullSearch();
  for(const role of ['anon','authenticated','unrelated']){
    await db.exec('set role '+role);
    if(role==='unrelated') await assert.rejects(columns(sample),/permission denied/);
    else {
      assert.equal((await columns(sample)).length,6);
      const result=await singleSong.loadActivation(columnClient(),{searchOnly:true});
      assert.deepEqual(result.records,baseline);
      assert.throws(()=>singleSong.recordForWrite(result.records[0]),/FULL_SONG_REQUIRED/);
    }
    await assert.rejects(db.query('select * from mindex_single_song.search61'),/permission denied/);
    await db.exec('reset role');
  }
  await db.exec('begin');
  try {
    await db.query("update mindex_single_song.records set payload=payload#-'{content,forms,0,lyrics}' where id=$1",[sample[0]]);
    assert.deepEqual((await columns(sample)).rows,await search(sample));
    await db.query("update mindex_single_song.records set payload=jsonb_set(payload,'{content,forms}','[]') where id=$1",[sample[0]]);
    assert.deepEqual((await columns(sample))[3][0],[]);
    await db.exec("update mindex_single_song.rollout set phase='maintenance'");
    assert.equal(await columns(sample),null);
  } finally {await db.exec('rollback');}
  await db.exec(await sql('2026-12-22-praise-search-columns-rollback.sql'));
  assert.deepEqual(await index(before),oldIndex);
  assert.deepEqual(await searchAttrs(),[{...prev[0],md5:'9b0cd2daa5e7e6cfd72b60fa6ab4f5a3'}]);
  await db.exec(await sql('2026-12-22-praise-search-precompute-rollback.sql'));
  assert.deepEqual(await searchAttrs(),prev);
  assert.deepEqual(await search(sample),prior);
  await db.exec('set role unrelated');
  await assert.rejects(search([entries[0][0]]),/permission denied/);
  for(const role of ['anon','authenticated']){
    await db.exec('reset role;set role '+role);
    const ids=entries.slice(0,200).map(e=>e[0]);
    assert.deepEqual(await search(ids),byId.map(({provenance,content,...row})=>({...row,searchOnly:true,
      content:{forms:[{id:'a',lyrics:'first'},{id:'b',lyrics:'second'}]}})));
    assert.equal(await search(ids.concat(entries[200][0])),null);
    assert.equal(await search(ids,'stale'),null);
    assert.deepEqual(await search(['SONG-CONT-0000-0001']),[]);
  }
  await db.exec('reset role');
  assert.deepEqual((await snapshot()).rows,hash);
  await db.exec("reset role;update mindex_single_song.records set revision=2 where id='SONG-CONT-0001-0001'");
  assert.equal(await index(before),null);
  const changed = await status();
  assert.deepEqual((await index(changed)).entries[0],['SONG-CONT-0001-0001',2]);
  // Verify the SQL field order against the real decoder, including nested values.
  const metadata={title:'제목',subtitle:'부제',original_title:'Original',hymn_no:1,
    scripture:['ref'],praise_types:['hymn'],metadata:{artist:'A'},related_song_ids:[sample[1]]};
  const audio_set={audioUrl:'https://example.invalid/x',audioFingerprint:'f',duration:2};
  const content={name:'판본',curated_version_name:'c',version_label:'v',raw_section_name:'r',
    output_title:'o',hymn_no:2,praise_types:['ccm'],metadata:{tags:['x']},audio_set,
    forms:[{id:'p',part_type:'Verse',part_number:2,part_variant:'b',label:'V2b',lyrics:'test',review_status:'reviewed'}]};
  await db.query('update mindex_single_song.records set payload=$1::jsonb,revision=3 where id=$2',
    [JSON.stringify({metadata,content,legacy:{versionId:'legacy'},relations:{related:[sample[1]]}}),sample[0]]);
  const afterEdit=await versions();
  assert.deepEqual(Object.keys(afterEdit).filter(id=>afterEdit[id]!==initial[id]),[sample[0]]);
  assert.deepEqual(await cached(sample),await brief(sample));
  const refreshed=await status();
  assert.deepEqual(await boot(),{status:refreshed,index:{...await index(refreshed),brief:1}});
  const {catalog}=await singleSong.loadActivation({...client},{searchOnly:true,catalogOnly:true});
  const original=catalog.get(sample[0]);
  assert.deepEqual(original.metadata,metadata);
  assert.deepEqual(original.content,{...content,_briefAudio:true,forms:[{...content.forms[0],sort_order:0}]});
  const draft=catalog.appSong(sample[0]);
  draft.metadata.artist='edit';
  draft.related_song_ids.push('edit');
  draft.versions[0].forms[0].lyrics='edit';
  draft.versions[0].metadata.tags.push('edit');
  draft.versions[0].audio_set.duration=99;
  assert.deepEqual(catalog.get(sample[0]),original);
  await db.exec("update mindex_single_song.rollout set phase='maintenance'");
  assert.equal(await cached(sample),null);
  assert.equal(await index(changed),null);
  assert.deepEqual(await boot(),{status:await status(),index:null});
  assert.equal(await readBatch([entries[0][0]]),null);
  assert.equal(await search([entries[0][0]]),null);
  await db.exec("update mindex_single_song.rollout set phase='native'");
  await db.exec('begin');
  try {
    await db.exec("update mindex_single_song.records set catalog_deleted=true where id>'SONG-CONT-0400-0001'");
    const small=await status();
    assert.equal(small.recordCount,400);
    assert.deepEqual(await boot(),{status:small,index:null});
    await db.exec("update mindex_single_song.records set catalog_deleted=true");
    assert.deepEqual(await boot(),{status:await status(),index:null});
  } finally { await db.exec('rollback'); }
  await db.exec(await sql('2026-12-21-praise-search-rows-rollback.sql'));
  await assert.rejects(search([entries[0][0]]),/does not exist/);
  await db.exec(await sql('2026-11-06-praise-catalog-index-rollback.sql'));
  assert.equal((await status()).catalogIndex,undefined);
  assert.deepEqual((await attributes()).rows,attrs);
  await assert.rejects(index(changed),/does not exist/);
  console.log(JSON.stringify({result:'PASS',checks:['precompute parity, single-row refresh, isolation, delete, rollback','exact old payload parity','search projection, order, role and cap','catalog epoch and manifest fence','maintenance fence','no access expansion to unrelated role','status owner, ACL, config and rows preserved','rollback']}));
} finally { await db.close(); }
