// PGLITE_ROOT points to an isolated install of @electric-sql/pglite.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";

const require = createRequire(resolve(process.env.PGLITE_ROOT || ".", "package.json"));
const {PGlite} = await import(pathToFileURL(require.resolve("@electric-sql/pglite")));
const db = new PGlite();
const a = "10000000-0000-0000-0000-000000000001";
const b = "10000000-0000-0000-0000-000000000002";
const primary = "CCM-1-2-3-4", secondary = "CCM-5-6-7-8";
const migration = async file => db.exec(await readFile(new URL("../migrations/"+file,import.meta.url),"utf8"));
const delta = async (known={}, id=a) => (await db.query(
  "select public.get_bulletin_source_delta_v1($1,'2026-12',null,$2) as result",
  [id, known],
)).rows[0].result;

try {
  await db.exec(`
    create role anon; create role authenticated; create role unrelated;
    create role mindex_single_writer; create role migration_runner;
    grant mindex_single_writer to migration_runner with admin true, inherit false, set false;
    grant create on schema public to migration_runner with grant option;
    create table mindex_worship_services (
      id uuid primary key, service_type_id text, service_date date, save_revision bigint,
      updated_at timestamptz default now(), title text, service_alias text, source_ref jsonb
    );
    create table mindex_worship_sections (id uuid primary key, service_id uuid);
    create table mindex_worship_elements (section_id uuid, praise_record_id text, song_id uuid, scripture_id uuid);
    create table mindex_songs (id uuid, title text, hymn_no integer);
    create table mindex_scriptures (id uuid, reference text);
    create table mindex_sunday_calendar (
      id uuid, date date, liturgical text, note text, church_schedule text,
      young_adult_prayer text, children_prayer text, youth_prayer text
    );
    create schema mindex_single_song;
    create table mindex_single_song.records (id text primary key, revision bigint, payload jsonb);
    create table mindex_single_song.state_id_alias_cache (alias text, record_id text, primary key(alias,record_id));
    grant usage on schema mindex_single_song to mindex_single_writer,migration_runner;
    grant select on all tables in schema mindex_single_song to mindex_single_writer;
    create function public.get_single_praise_records_v1(ids text[]) returns jsonb
    language plpgsql stable security definer set search_path=pg_catalog as $$
    begin
      if current_setting('mindex.test_refuse_praise_body',true)='yes' then raise exception 'Unexpected Praise body read'; end if;
      return (select coalesce(jsonb_agg(payload||jsonb_build_object('revision',revision) order by id),'[]'::jsonb)
        from mindex_single_song.records
        where id in (select unnest(ids) union select record_id from mindex_single_song.state_id_alias_cache where alias=any(ids)));
    end $$;
    alter function public.get_single_praise_records_v1(text[]) owner to mindex_single_writer;
    revoke all on function public.get_single_praise_records_v1(text[]) from public;
    grant execute on function public.get_single_praise_records_v1(text[]) to anon,authenticated;
    create function public.get_worship_service_v1(sid uuid) returns jsonb language plpgsql stable as $$
    begin
      if current_setting('mindex.test_refuse_body', true)='yes' then raise exception 'Unexpected aggregate read'; end if;
      return (select jsonb_build_object('service',to_jsonb(s),'revision',s.save_revision::text,
        'sections','[]'::jsonb,'elements','[]'::jsonb) from public.mindex_worship_services s where id=sid);
    end $$;
    grant select on all tables in schema public to anon,authenticated;
    alter table mindex_worship_services enable row level security;
    create policy fixture_visibility on mindex_worship_services for select using (service_type_id='youth');
    insert into mindex_worship_services(id,service_type_id,service_date,save_revision,title,source_ref) values
      ('${a}','youth','2026-12-06',1,'청소년부','{}'),
      ('${b}','youth','2026-12-13',2,'휴회','{"no_gathering":true,"mindexServiceDocument":{"large":"omit"}}'),
      ('10000000-0000-0000-0000-000000000003','other','2026-12-06',1,'Hidden','{}');
    insert into mindex_worship_sections values ('${a}','${a}');
    insert into mindex_worship_elements values ('${a}','${primary}',null,null),
      ('${a}','shared-alias',null,null), ('${a}','missing-id',null,null), ('${a}',null,'${b}',null);
    insert into mindex_songs values ('${b}','Legacy',18);
    insert into mindex_single_song.records values
      ('${primary}',1,'{"id":"${primary}","metadata":{"title":"곡"},"content":{}}'),
      ('${secondary}',1,'{"id":"${secondary}","metadata":{"title":"연결"},"content":{}}');
    insert into mindex_single_song.state_id_alias_cache values ('shared-alias','${primary}'),('shared-alias','${secondary}');
  `);
  for (const file of [
    "2026-09-23-bulletin-content-layout.sql",
    "2026-12-05-bulletin-monthly-schedule.sql",
    "2026-12-06-bulletin-source-delta.sql",
  ]) await migration(file);
  await db.exec(`
    insert into mindex_bulletins(service_id,content) values ('${b}',
      '{"fields":{"issue":"31","news":"omit","monthlyTheme":"theme"},"reuse":{"common":{"welcome":"hi"}}}');
    insert into mindex_bulletin_monthly_schedules(month,events) values ('2026-12','일정');
    alter function public.get_bulletin_source_delta_v1(uuid,text,text,jsonb) owner to migration_runner;
    set role anon;
  `);
  const first = await delta();
  assert.equal(Object.keys(first.changed).length,7);
  assert.deepEqual(first.changed.history[0].content,{fields:{issue:"31",monthlyTheme:"theme"},reuse:{common:{welcome:"hi"}}});
  assert.deepEqual(first.changed.services.find(service=>service.id===b).source_ref,{no_gathering:true});
  assert.equal(first.changed.songs.native[0].revision,1);
  assert.deepEqual(first.changed.songs.native.map(song=>song.id),[primary,secondary]);
  assert.deepEqual(first.changed.songs.legacy,[{id:b,title:"Legacy",hymn_no:18}]);
  assert.equal(first.changed.monthly.events,"일정");
  assert.equal(await delta({},"10000000-0000-0000-0000-000000000003"),null);

  await db.exec("set mindex.test_refuse_praise_body='yes'");
  await assert.rejects(delta(first.tokens),/Unexpected Praise body read/);
  await db.exec("reset role; set role migration_runner");
  await migration("2026-12-06-bulletin-source-praise-revision-first.sql");
  await db.exec("reset role; set role anon");
  assert.deepEqual(await delta(first.tokens),{tokens:first.tokens,changed:{}});
  await assert.rejects(delta({...first.tokens,songs:"stale"}),/Unexpected Praise body read/);
  await db.exec("set mindex.test_refuse_praise_body='no'");
  assert.deepEqual(await delta(),first);
  await db.exec("set mindex.test_refuse_body='yes'");
  assert.deepEqual((await delta(first.tokens)).changed,{});
  await db.exec("reset role; update mindex_bulletin_monthly_schedules set events='새 일정'; set role anon");
  const schedule = await delta(first.tokens);
  assert.deepEqual(Object.keys(schedule.changed),["monthly"]);
  assert.equal(schedule.changed.monthly.revision,2);
  await db.exec("reset role; set role migration_runner");
  await migration("2026-12-06-bulletin-source-song-record-delta.sql");
  await db.exec("reset role; set role anon; set mindex.test_refuse_body='no'");
  const cold = await delta({songRevisions:{}});
  await db.exec("set mindex.test_refuse_body='yes'");
  assert.deepEqual(cold.tokens,schedule.tokens);
  assert.deepEqual(cold.changed.songs.native,first.changed.songs.native);
  assert.deepEqual(cold.changed.songs.revisions,[[primary,1],[secondary,1]]);
  const ready = {...cold.tokens,songRevisions:Object.fromEntries(cold.changed.songs.revisions)};
  assert.deepEqual((await delta(ready)).changed,{});
  await db.exec(`reset role; update mindex_single_song.records set revision=revision+1 where id='${secondary}'; set role anon`);
  const praise = await delta(schedule.tokens);
  assert.deepEqual(Object.keys(praise.changed),["songs"]);
  assert.deepEqual(praise.changed.songs.native.map(song=>song.revision),[1,2]);
  assert(!Object.hasOwn(praise.changed.songs,"revisions"));
  await db.exec("reset role");
  await db.query("insert into mindex_single_song.state_id_alias_cache values ($1,$2)",[secondary,primary]);
  await db.exec("set role anon");
  const perSong = await delta(ready);
  assert.deepEqual(Object.keys(perSong.changed),["songs"]);
  assert.deepEqual(perSong.changed.songs.revisions,[[primary,1],[secondary,2]]);
  assert.deepEqual(perSong.changed.songs.native,[praise.changed.songs.native[1]]);
  await db.exec(`reset role; delete from mindex_single_song.state_id_alias_cache where record_id='${secondary}';
    update mindex_songs set title='Legacy edited' where id='${b}'; set role anon`);
  const reconnected = await delta({...perSong.tokens,songRevisions:Object.fromEntries(perSong.changed.songs.revisions)});
  assert.deepEqual(Object.keys(reconnected.changed),["songs"]);
  assert.deepEqual(reconnected.changed.songs.revisions,[[primary,1]]);
  assert.deepEqual(reconnected.changed.songs.native,[]);
  assert.equal(reconnected.changed.songs.legacy[0].title,"Legacy edited");
  await db.exec("reset role; delete from mindex_bulletin_monthly_schedules; set role anon");
  assert.deepEqual((await delta(reconnected.tokens)).changed,{monthly:null});
  await db.exec("reset role; set mindex.test_refuse_body='no'; update mindex_worship_services set save_revision=3 where id='"+a+"'; set role anon");
  assert.equal((await delta(praise.tokens)).changed.aggregate.revision,"3");

  await db.exec("reset role; delete from mindex_worship_elements where praise_record_id is not null; set role anon; set mindex.test_refuse_praise_body='yes'");
  assert.deepEqual((await delta()).changed.songs,{native:[],legacy:[{id:b,title:"Legacy edited",hymn_no:18}]});
  await db.exec("reset role; set role unrelated");
  await assert.rejects(delta(),/permission denied/);
  await assert.rejects(db.query("select public.get_bulletin_praise_revision_keys_v1(array['shared-alias'])"),/permission denied/);
  await assert.rejects(db.query("select public.get_bulletin_praise_records_exact_v1(array['shared-alias'])"),/permission denied/);
  console.log("PASS SQL per-song Praise deltas, token and alias compatibility, legacy fallback and invoker permissions");
} finally {
  await db.close();
}
