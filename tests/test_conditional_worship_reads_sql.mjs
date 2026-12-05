// PGLITE_ROOT points to an isolated install of @electric-sql/pglite.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const require = createRequire(resolve(process.env.PGLITE_ROOT || '.', 'package.json'));
const {PGlite} = await import(pathToFileURL(require.resolve('@electric-sql/pglite')));
const db = new PGlite();
const sid = '00000000-0000-4000-8000-000000000001';
const hidden = '00000000-0000-4000-8000-000000000002';
const a = 'SONG-CONT-0001-0001', b = 'SONG-CONT-0002-0001', old = 'SONG-CONT-9999-0001';
const result = async (sql, values) => (await db.query(sql, values)).rows[0].value;
const service = (id, revision) => result('select public.get_worship_service_if_changed_v1($1,$2) as value', [id,revision]);
const live = (id, revision, songs) => result('select public.get_presenter_live_changes_v1($1,$2,$3) as value', [id,revision,songs]);
const unchanged = {worshipChanged:false,praise:{changed:[],missing:[]}};

try {
  await db.exec(`
    create role anon; create role authenticated; create role outsider;
    create role mindex_single_writer; create role migration_runner;
    grant mindex_single_writer to migration_runner with admin true, inherit false, set false;
    grant create on schema public to migration_runner with grant option;
    create table public.mindex_worship_services(id uuid primary key,save_revision bigint, visible boolean);
    alter table public.mindex_worship_services enable row level security;
    grant select on public.mindex_worship_services to anon,authenticated,outsider;
    create policy visible_service on public.mindex_worship_services for select using (visible);
    insert into public.mindex_worship_services values ('${sid}',2,true),('${hidden}',9,false);
    create function public.get_worship_service_v1(sid uuid) returns jsonb
    language plpgsql stable set search_path=pg_catalog as $body$
    begin
      if current_setting('mindex.test_refuse_body',true)='yes' then raise exception 'Unexpected body read'; end if;
      return (select jsonb_build_object('service',jsonb_build_object('id',id),'revision',save_revision::text,
        'sections','[]'::jsonb,'elements','[]'::jsonb) from public.mindex_worship_services where id=sid);
    end $body$;
    create schema mindex_single_song;
    grant usage on schema mindex_single_song to mindex_single_writer;
    grant usage on schema mindex_single_song to migration_runner;
    create table mindex_single_song.records(id text primary key,revision bigint,payload jsonb);
    create table mindex_single_song.state_id_alias_cache(alias text primary key,record_id text);
    grant select on all tables in schema mindex_single_song to mindex_single_writer;
    insert into mindex_single_song.records values
      ('${a}',1,'{"id":"${a}","metadata":{"title":"A"},"content":{}}'),
      ('${b}',2,'{"id":"${b}","metadata":{"title":"B"},"content":{}}');
    insert into mindex_single_song.state_id_alias_cache values ('${old}','${a}');
    create function public.get_single_praise_records_v1(ids text[]) returns jsonb
    language sql stable security definer set search_path=pg_catalog as $body$
      select jsonb_agg(payload||jsonb_build_object('revision',revision) order by id)
      from mindex_single_song.records
      where id in (select unnest(ids) union select record_id from mindex_single_song.state_id_alias_cache where alias=any(ids))
    $body$;
    alter function public.get_single_praise_records_v1(text[]) owner to mindex_single_writer;
    revoke all on function public.get_single_praise_records_v1(text[]) from public;
    grant execute on function public.get_single_praise_records_v1(text[]) to anon,authenticated;
  `);
  const memberships = () => result(`select jsonb_agg(to_jsonb(m) order by grantor) as value from pg_auth_members m
    where roleid='mindex_single_writer'::regrole and member='migration_runner'::regrole`);
  const before = await memberships();
  await db.exec('set role migration_runner');
  await db.exec(await readFile(new URL('../migrations/2026-12-06-conditional-worship-and-live-praise.sql', import.meta.url),'utf8'));
  await db.exec('reset role');
  assert.deepEqual(await memberships(),before);
  await db.exec("set role anon; set mindex.test_refuse_body='yes'");
  assert.deepEqual(await service(sid,'2'),{status:'unchanged'});
  assert.deepEqual(await service(hidden,'9'),{status:'missing'});
  assert.deepEqual(await live(sid,'2',{[a]:1,[b]:2}),unchanged);
  assert.deepEqual(await live(hidden,'9',{[a]:0}),{worshipChanged:true});
  await assert.rejects(db.query('select * from mindex_single_song.records'), /permission denied/);
  const changed = await live(sid,'2',{[a]:1,[b]:1});
  assert.deepEqual(changed.praise.changed.map(row=>[row.id,row.revision]),[[b,2]]);
  assert.deepEqual((await live(sid,'2',{[old]:1})).praise.changed.map(row=>row.id),[a]);
  assert.deepEqual((await live(sid,'2',{'SONG-CONT-0003-0001':1})).praise.missing,['SONG-CONT-0003-0001']);
  assert.deepEqual(await live(sid,'1',{[a]:0,[b]:0}),{worshipChanged:true});
  await db.exec("set mindex.test_refuse_body='no'");
  for (const rev of ['1',null]) {
    const read = await service(sid,rev);
    assert.equal(read.status,'changed');
    assert.equal(read.aggregate.revision,'2');
  }
  await db.exec('reset role; set role outsider');
  await assert.rejects(service(sid,'2'), /permission denied/);
  await assert.rejects(live(sid,'2',{}), /permission denied/);
  await assert.rejects(result('select public.get_live_praise_delta_v1($1) as value', [{[a]:0}]), /permission denied/);
  console.log('PASS conditional worship and live Praise SQL, aliases/missing records, RLS and function grants');
} finally {
  await db.close();
}
