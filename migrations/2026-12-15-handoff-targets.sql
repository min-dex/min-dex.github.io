begin;

-- Match the SHA-256 suffix shared by all authors of one document.
-- Known keys keep the normal revision/tombstone and stale-response rules.
create or replace function public.mindex_handoff_read_v1(
 p_token text,p_scope text,p_revisions jsonb,p_targets text[]
)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,pg_temp as $$
declare owner_id text;
begin
 if p_scope is distinct from 'device' then raise exception 'INVALID_STATE_SCOPE'; end if;
 owner_id:=mindex_state_private.owner(p_token,p_scope);
 if jsonb_typeof(p_revisions) is distinct from 'object' or p_targets is null
  or exists(select from unnest(p_targets) t where t is null or t !~ '^[a-f0-9]{64}$')
 then raise exception 'INVALID_HANDOFF_FILTER'; end if;
 if exists (
  select from jsonb_object_keys(p_revisions) known(key)
  where not exists (
   select from mindex_state_private.entries e
   where e.owner_hash=owner_id and e.scope=p_scope and e.key=known.key
    and starts_with(e.key,'mindex.handoff.draft.v1:')
  )
 ) then raise exception 'STALE_STATE_RESPONSE'; end if;
 return coalesce((
  select jsonb_agg(jsonb_build_object('key',e.key,'value',e.value,
   'revision',e.revision::text,'requestId',e.request_id) order by e.key)
  from mindex_state_private.entries e
  where e.owner_hash=owner_id and e.scope=p_scope
   and starts_with(e.key,'mindex.handoff.draft.v1:')
   and (p_revisions ? e.key or right(e.key,64)=any(p_targets))
   and (p_revisions->>e.key) is distinct from e.revision::text
 ),'[]'::jsonb);
end $$;

revoke all on function public.mindex_handoff_read_v1(text,text,jsonb,text[]) from public;
grant execute on function public.mindex_handoff_read_v1(text,text,jsonb,text[]) to anon,authenticated;
notify pgrst,'reload schema';
commit;
