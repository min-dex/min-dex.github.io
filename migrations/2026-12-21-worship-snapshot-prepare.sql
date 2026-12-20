-- Apply after 2026-12-21-worship-recovery-pair.sql. No canonical mutation here.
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
 pair:=public.mindex_worship_prepare_v1(p_token,p_pending_key,p_pending_value,
   p_pending_revision,p_pending_id,p_history_value,p_history_revision,p_history_id);
 return pair||jsonb_build_object('latest',latest);
end $$;
revoke all on function public.mindex_worship_snapshot_prepare_v1(text,text,text,text,uuid,text,text,uuid,text,text,text,uuid) from public;
grant execute on function public.mindex_worship_snapshot_prepare_v1(text,text,text,text,uuid,text,text,uuid,text,text,text,uuid) to anon,authenticated;
notify pgrst,'reload schema';
commit;
