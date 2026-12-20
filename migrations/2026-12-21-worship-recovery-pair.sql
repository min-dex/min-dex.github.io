-- Optional transport for two independent device writes. No table access,
-- new authority or change to the worship transaction / delete boundary.
begin;
create or replace function public.mindex_worship_prepare_v1(
 p_token text, p_pending_key text, p_pending_value text,
 p_pending_revision text, p_pending_id uuid,
 p_history_value text, p_history_revision text, p_history_id uuid
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp as $$
declare pending jsonb; history jsonb;
begin
 if p_pending_key is null or p_pending_key !~ '^mindex\.atomic\.pending\.v[12]:'
    or p_pending_value is null or p_history_value is null or p_pending_id=p_history_id
 then raise exception 'INVALID_WORSHIP_PREPARE'; end if;
 pending:=public.mindex_state_write_v1(p_token,'device',p_pending_key,
   p_pending_value,p_pending_revision,p_pending_id);
 history:=public.mindex_state_write_v1(p_token,'device','mindex.worshipRecoverySnapshots.v1',
   p_history_value,p_history_revision,p_history_id);
 return jsonb_build_object('prepare',pending,'history',history);
end $$;
revoke all on function public.mindex_worship_prepare_v1(text,text,text,text,uuid,text,text,uuid) from public;
grant execute on function public.mindex_worship_prepare_v1(text,text,text,text,uuid,text,text,uuid) to anon,authenticated;
notify pgrst,'reload schema';
commit;
