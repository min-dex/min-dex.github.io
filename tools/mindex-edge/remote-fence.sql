-- Install with legacy-fence.sql before the final drain. Never journal
-- operational sessions, codes, session keys or private authentication state.
begin;
set local lock_timeout='2s';
create function mindex_cutover.session_write() returns trigger
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare stopped boolean;
begin
 select frozen into strict stopped from mindex_cutover.control where singleton for share;
 if stopped then
  raise exception using errcode='P0001',message='민덱스를 업데이트하고 원격 연결을 다시 시작해 주세요. MINDEX_UPDATE_REQUIRED';
 end if;
 return null;
end $$;
revoke all on function mindex_cutover.session_write() from public,anon,authenticated;
do $$
declare rel regclass;
begin
 foreach rel in array array[
  'mindex_remote_private.outputs'::regclass,
  'mindex_remote_private.admin_links'::regclass,
  'mindex_remote_private.guest_links'::regclass,
  'mindex_remote_private.admin_sessions'::regclass,
  'mindex_remote_private.codes'::regclass,
  'mindex_monitor_private.sessions'::regclass
 ] loop
  execute format('create trigger mindex_session_write before insert or update or delete on %s for each statement execute function mindex_cutover.session_write()',rel);
 end loop;
end $$;
create function mindex_cutover.check_active() returns trigger
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
 if new.frozen and not old.frozen then
  if current_setting('transaction_isolation')<>'read committed' then
   raise exception 'MINDEX_REQUIRES_READ_COMMITTED';
  end if;
  if exists(select from mindex_remote_private.outputs where seen_at>clock_timestamp()-interval '30 seconds')
    or exists(select from mindex_monitor_private.sessions where kind='reporter'
      and last_seen>clock_timestamp()-interval '180 seconds' and status->'output'='true'::jsonb) then
   raise exception 'MINDEX_ACTIVE_OUTPUT';
  end if;
 end if;
 return new;
end $$;
revoke all on function mindex_cutover.check_active() from public,anon,authenticated;
create trigger mindex_check_active after update on mindex_cutover.control
for each row execute function mindex_cutover.check_active();
commit;
