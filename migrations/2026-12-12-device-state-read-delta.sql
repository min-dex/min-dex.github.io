begin;

create or replace function public.mindex_state_read_delta_v1(
 p_token text,p_scope text,p_revisions jsonb
)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,pg_temp as $$
declare owner_id text;
begin
 if p_scope is distinct from 'device' then raise exception 'INVALID_STATE_SCOPE'; end if;
 owner_id:=mindex_state_private.owner(p_token,p_scope);
 if jsonb_typeof(p_revisions) is distinct from 'object' then raise exception 'INVALID_STATE_REVISIONS'; end if;

 -- A normal deletion retains its row and advances its revision. A missing
 -- known row means the snapshot cannot safely update the confirmed mirror.
 if exists (
  select from jsonb_object_keys(p_revisions) as known(key)
  where not exists (
   select from mindex_state_private.entries e
   where e.owner_hash=owner_id and e.scope=p_scope and e.key=known.key
  )
 ) then raise exception 'STALE_STATE_RESPONSE'; end if;

 return coalesce((
  select jsonb_agg(jsonb_build_object('key',e.key,'value',e.value,
   'revision',e.revision::text,'requestId',e.request_id) order by e.key)
  from mindex_state_private.entries e
  where e.owner_hash=owner_id and e.scope=p_scope
   and (p_revisions->>e.key) is distinct from e.revision::text
 ),'[]'::jsonb);
end $$;

revoke all on function public.mindex_state_read_delta_v1(text,text,jsonb) from public;
grant execute on function public.mindex_state_read_delta_v1(text,text,jsonb) to anon,authenticated;
notify pgrst,'reload schema';
commit;
