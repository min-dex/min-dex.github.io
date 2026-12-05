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
const delta = async (known={}, id=a) => (await db.query(
  "select public.get_bulletin_source_delta_v1($1,'2026-12',null,$2) as result",
  [id, known],
)).rows[0].result;

try {
  await db.exec(`
    create role anon; create role authenticated; create role unrelated;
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
    create table native_praise_fixture (id text primary key, revision bigint, metadata jsonb);
    create function public.get_single_praise_records_v1(ids text[]) returns jsonb language sql stable
    as $$ select jsonb_agg(jsonb_build_object('id',id,'revision',revision,'metadata',metadata,'content','{}'::jsonb))
          from public.native_praise_fixture where id=any(ids) $$;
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
    insert into mindex_worship_elements values ('${a}','CCM-1-2-3-4',null,null);
    insert into native_praise_fixture values ('CCM-1-2-3-4',1,'{"title":"곡"}');
  `);
  for (const file of [
    "2026-09-23-bulletin-content-layout.sql",
    "2026-12-05-bulletin-monthly-schedule.sql",
    "2026-12-06-bulletin-source-delta.sql",
  ]) await db.exec(await readFile(new URL("../migrations/"+file,import.meta.url),"utf8"));
  await db.exec(`
    insert into mindex_bulletins(service_id,content) values ('${b}',
      '{"fields":{"issue":"31","news":"omit","monthlyTheme":"theme"},"reuse":{"common":{"welcome":"hi"}}}');
    insert into mindex_bulletin_monthly_schedules(month,events) values ('2026-12','일정');
    set role anon;
  `);
  const first = await delta();
  assert.equal(Object.keys(first.changed).length,7);
  assert.deepEqual(first.changed.history[0].content,{fields:{issue:"31",monthlyTheme:"theme"},reuse:{common:{welcome:"hi"}}});
  assert.deepEqual(first.changed.services.find(service=>service.id===b).source_ref,{no_gathering:true});
  assert.equal(first.changed.songs.native[0].revision,1);
  assert.equal(first.changed.monthly.events,"일정");
  assert.equal(await delta({},"10000000-0000-0000-0000-000000000003"),null);
  await db.exec("set mindex.test_refuse_body='yes'");
  assert.deepEqual((await delta(first.tokens)).changed,{});
  await db.exec("reset role; update mindex_bulletin_monthly_schedules set events='새 일정'; set role anon");
  const schedule = await delta(first.tokens);
  assert.deepEqual(Object.keys(schedule.changed),["monthly"]);
  assert.equal(schedule.changed.monthly.revision,2);
  await db.exec("reset role; update native_praise_fixture set revision=revision+1; set role anon");
  const praise = await delta(schedule.tokens);
  assert.deepEqual(Object.keys(praise.changed),["songs"]);
  await db.exec("reset role; delete from mindex_bulletin_monthly_schedules; set role anon");
  assert.deepEqual((await delta(praise.tokens)).changed,{monthly:null});
  await db.exec("reset role; set mindex.test_refuse_body='no'; update mindex_worship_services set save_revision=3 where id='"+a+"'; set role anon");
  assert.equal((await delta(praise.tokens)).changed.aggregate.revision,"3");
  await db.exec("reset role; set role unrelated");
  await assert.rejects(delta(),/permission denied/);
  console.log("PASS SQL source deltas, edition projections, deletion, and invoker permissions");
} finally {
  await db.close();
}
