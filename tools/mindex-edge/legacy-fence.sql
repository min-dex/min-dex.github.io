-- Apply to Mindex only. Install in capture mode, do not enable D1 here.
begin;
set local lock_timeout='2s';
create schema mindex_cutover;
revoke all on schema mindex_cutover from public,anon,authenticated;
create table mindex_cutover.control(singleton boolean primary key check(singleton),frozen boolean not null);
insert into mindex_cutover.control values(true,false);
-- Not a sequence cursor. Concurrent transactions can commit in any order.
create table mindex_cutover.dirty(
 relation_name text not null, identity_key jsonb not null, stamp uuid not null,
 primary key(relation_name,identity_key));
revoke all on all tables in schema mindex_cutover from public,anon,authenticated;
create function mindex_cutover.legacy_write() returns trigger
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
 rec jsonb; previous_ident jsonb; ident jsonb; k text; which text; stopped boolean;
begin
 if tg_table_schema='storage' then
  if (tg_op='INSERT' or old.bucket_id is distinct from 'mindex-worship-media') and
    (tg_op='DELETE' or new.bucket_id is distinct from 'mindex-worship-media') then return null; end if;
 end if;
 select frozen into strict stopped from mindex_cutover.control where singleton for share;
 if stopped then
  raise exception using errcode='P0001',message='민덱스를 업데이트한 뒤 저장해 주세요. 기존 버전에서는 저장할 수 없습니다. MINDEX_UPDATE_REQUIRED';
 end if;
 foreach which in array array['old','new'] loop
  if (which='old' and tg_op='INSERT') or (which='new' and tg_op='DELETE') then continue; end if;
  if which='old' then rec:=to_jsonb(old); else rec:=to_jsonb(new); end if;
  if tg_table_schema='storage' and rec->>'bucket_id'<>'mindex-worship-media' then continue; end if;
  ident:='{}'::jsonb;
  foreach k in array tg_argv loop
   if rec->>k is null then raise exception 'missing replica key';end if;
   ident:=ident||jsonb_build_object(k,rec->k);
  end loop;
  if previous_ident=ident then continue; end if;
  previous_ident:=ident;
  insert into mindex_cutover.dirty values(tg_table_schema||'.'||tg_table_name,ident,gen_random_uuid())
  on conflict(relation_name,identity_key) do update set stamp=excluded.stamp;
 end loop;
 return null;
end $$;
revoke all on function mindex_cutover.legacy_write() from public,anon,authenticated;
do $$
declare rel regclass; keys text;
begin
 for rel,keys in select t::regclass,k from (values
 ('public.mindex_worship_services','id'),
 ('public.mindex_worship_sections','id,service_id'),
 ('public.mindex_worship_elements','id,section_id'),
 ('public.mindex_worship_slides','id,element_id'),
 ('public.mindex_reference_links','id'),
 ('public.mindex_worship_import_sources','id'),
 ('public.mindex_worship_service_types','id'),
 ('public.mindex_sunday_calendar','id'),
 ('public.mindex_bulletins','service_id'),
 ('public.mindex_bulletin_templates','template_key'),
 ('public.mindex_bulletin_monthly_schedules','month'),
 ('mindex_single_song.records','id'),
 ('mindex_state_private.entries','owner_hash,scope,key'),
 ('storage.objects','bucket_id,name')) as x(t,k)
 loop
  if exists(select from unnest(string_to_array(keys,',')) col where not exists(
   select from pg_attribute where attrelid=rel and attname=col and not attisdropped)) then raise exception 'invalid replica contract %',rel;end if;
  execute format('create trigger mindex_legacy_write after insert or update or delete on %s for each row execute function mindex_cutover.legacy_write(%s)',rel,keys);
 end loop;
end $$;
commit;
