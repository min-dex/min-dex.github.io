-- Apply only during a quiet window after read-only checks. Do not touch payloads.
begin;
set local lock_timeout='2s';
lock table mindex_state_private.entries in share row exclusive mode;
create table if not exists mindex_state_private.owner_usage (
 owner_hash text primary key,
 used_bytes bigint not null check (used_bytes between 0 and 33554432)
);
alter table mindex_state_private.owner_usage enable row level security;
revoke all on mindex_state_private.owner_usage from public,anon,authenticated;
-- Rebuild on replay under the same lock. Fail closed on pre-existing overage.
delete from mindex_state_private.owner_usage;
insert into mindex_state_private.owner_usage
 select owner_hash,coalesce(sum(octet_length(value)),0)
 from mindex_state_private.entries group by owner_hash;

create or replace function mindex_state_private.count_entry_bytes() returns trigger
language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare diff bigint:=0;
begin
 if tg_op='TRUNCATE' then
  delete from mindex_state_private.owner_usage;
  return null;
 end if;
 if tg_op<>'INSERT' then
  diff:=-coalesce(octet_length(old.value),0);
  if tg_op='DELETE' or old.owner_hash is distinct from new.owner_hash then
   update mindex_state_private.owner_usage set used_bytes=used_bytes+diff where owner_hash=old.owner_hash;
   if not found then raise exception 'STATE_USAGE_MISSING'; end if;
   if tg_op='DELETE' then return null; end if;
   diff:=0;
  end if;
 end if;
 diff:=diff+coalesce(octet_length(new.value),0);
 if diff=0 and tg_op='UPDATE' and old.owner_hash=new.owner_hash then return null; end if;
 -- A concurrent writer must pass the limit against the committed counter.
 if diff>=0 then
  insert into mindex_state_private.owner_usage values(new.owner_hash,0) on conflict do nothing;
 end if;
 update mindex_state_private.owner_usage set used_bytes=used_bytes+diff
  where owner_hash=new.owner_hash and used_bytes+diff<=33554432;
 if not found then raise exception 'STATE_NAMESPACE_FULL'; end if;
 return null;
end $fn$;
revoke all on function mindex_state_private.count_entry_bytes() from public,anon,authenticated;
create or replace trigger count_entry_bytes after insert or update or delete on mindex_state_private.entries
 for each row execute function mindex_state_private.count_entry_bytes();
create or replace trigger reset_entry_bytes after truncate on mindex_state_private.entries
 for each statement execute function mindex_state_private.count_entry_bytes();

do $migration$
declare
 definition text:=pg_get_functiondef('public.mindex_state_write_v1(text,text,text,text,text,uuid)'::regprocedure);
 prior text:=$old$if (select coalesce(sum(octet_length(value)),0) from mindex_state_private.entries where owner_hash=owner_id)
 -coalesce(octet_length(current_row.value),0)+coalesce(octet_length(p_value),0)>33554432
 then raise exception 'STATE_NAMESPACE_FULL'; end if;$old$;
 replacement text:='-- Quota enforced by count_entry_bytes on the actual row change.';
begin
 if strpos(definition,prior)>0 then
  execute replace(definition,prior,replacement);
 elsif strpos(definition,replacement)=0 then raise exception 'STATE_QUOTA_DEFINITION_CHANGED';
 end if;
end $migration$;
-- Only used after a statement timeout. The signature covers the whole scope,
-- including tombstones. No value is returned outside the normal read scope.
create or replace function public.mindex_state_read_page_v1(p_token text,p_scope text,p_after text)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,pg_temp as $page$
declare owner_id text; result jsonb;
begin
 owner_id:=mindex_state_private.owner(p_token,p_scope);
 with meta as materialized (
  select key,revision,request_id,coalesce(octet_length(value),0) as bytes
  from mindex_state_private.entries where owner_hash=owner_id and scope=p_scope
 ), candidates as (
  select key,sum(bytes) over(order by key rows between unbounded preceding and 1 preceding) as prior_bytes
  from meta where p_after is null or key>p_after order by key limit 256
 ), batch as (
  select key from candidates where coalesce(prior_bytes,0)<1048576
 )
 select jsonb_build_object(
  'version',(select md5(coalesce(jsonb_agg(jsonb_build_array(key,revision,request_id) order by key)::text,'[]')) from meta),
  'total',(select count(*) from meta),
  'rows',coalesce((select jsonb_agg(jsonb_build_object('key',e.key,'value',e.value,
   'revision',e.revision::text,'requestId',e.request_id) order by e.key)
   from batch b join mindex_state_private.entries e on e.key=b.key
   where e.owner_hash=owner_id and e.scope=p_scope),'[]'::jsonb)
 ) into result;
 return result;
end $page$;
revoke all on function public.mindex_state_read_page_v1(text,text,text) from public;
grant execute on function public.mindex_state_read_page_v1(text,text,text) to anon,authenticated;
notify pgrst,'reload schema';
commit;
