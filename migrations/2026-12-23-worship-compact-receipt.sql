-- Optional compact receipt. Keep legacy writes, signature and ACLs.
begin;
create or replace function public.mindex_worship_snapshot_prepare_v1(
 p_token text, p_pending_key text, p_pending_value text,
 p_pending_revision text, p_pending_id uuid,
 p_history_value text, p_history_revision text, p_history_id uuid,
 p_latest_key text, p_latest_value text, p_latest_revision text, p_latest_id uuid
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp as $$
declare latest jsonb; pair jsonb; sid text;
begin
 sid:=p_latest_value::jsonb->>'serviceId';
 if nullif(sid,'') is null or p_latest_key is distinct from 'mindex.worshipRecoverySnapshot.latest.v1.'||sid
    or (p_pending_value::jsonb#>>'{request,serviceId}') is distinct from sid
    or p_latest_id in (p_pending_id,p_history_id)
 then raise exception 'INVALID_WORSHIP_SNAPSHOT'; end if;
 latest:=public.mindex_state_write_v1(p_token,'device',p_latest_key,
   p_latest_value,p_latest_revision,p_latest_id);
 if p_history_value is null and p_history_id is null
    and (p_history_revision is null or p_history_revision='receipt-v1') then
  if p_pending_key is null or p_pending_key !~ '^mindex\.atomic\.pending\.v[12]:'
     or p_pending_value is null then raise exception 'INVALID_WORSHIP_PREPARE'; end if;
  pair:=public.mindex_state_write_v1(p_token,'device',p_pending_key,
    p_pending_value,p_pending_revision,p_pending_id);
  if p_history_revision='receipt-v1' then
   latest:=(latest-'value')||jsonb_build_object('sha256',encode(sha256(convert_to(latest->>'value','UTF8')),'hex'));
   pair:=(pair-'value')||jsonb_build_object('sha256',encode(sha256(convert_to(pair->>'value','UTF8')),'hex'));
  end if;
  return jsonb_build_object('latest',latest,'prepare',pair);
 end if;
 pair:=public.mindex_worship_prepare_v1(p_token,p_pending_key,p_pending_value,
   p_pending_revision,p_pending_id,p_history_value,p_history_revision,p_history_id);
 return pair||jsonb_build_object('latest',latest);
end $$;
notify pgrst,'reload schema';
commit;
