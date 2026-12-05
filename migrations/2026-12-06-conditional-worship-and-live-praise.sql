-- Unapplied. Keep existing grants, canonical readers and live output snapshots.
begin;

create or replace function public.get_worship_service_if_changed_v1(sid uuid, known_revision text)
returns jsonb language sql stable security invoker set search_path=pg_catalog as $$
  select coalesce((
    select case when w.save_revision::text=$2
      then jsonb_build_object('status','unchanged')
      else jsonb_build_object('status','changed','aggregate',public.get_worship_service_v1(w.id)) end
    from public.mindex_worship_services w where w.id=$1
  ),jsonb_build_object('status','missing'))
$$;
revoke all on function public.get_worship_service_if_changed_v1(uuid,text) from public;
grant execute on function public.get_worship_service_if_changed_v1(uuid,text) to anon,authenticated;

-- Same owner and reader roles as the canonical Praise reader. Use its private
-- alias index so unchanged polls do not read or detoast lyrics/version payloads.
do $guard$
begin
  if not exists (
    select 1 from pg_proc
    where oid='public.get_single_praise_records_v1(text[])'::regprocedure
      and prosecdef and pg_get_userbyid(proowner)='mindex_single_writer'
      and strpos(prosrc,'mindex_single_song.state_id_alias_cache')>0
  ) or not has_table_privilege('mindex_single_writer','mindex_single_song.records','SELECT')
    or not has_table_privilege('mindex_single_writer','mindex_single_song.state_id_alias_cache','SELECT')
    or not has_function_privilege('anon','public.get_single_praise_records_v1(text[])','EXECUTE')
    or not has_function_privilege('authenticated','public.get_single_praise_records_v1(text[])','EXECUTE') then
    raise exception 'PRAISE_READER_CONTRACT_CHANGED';
  end if;
end $guard$;

create or replace function public.get_live_praise_delta_v1(known jsonb)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
  with requested as materialized (
    select e.key as id,e.value as revision
    from jsonb_each_text($1) e
  ), matches as materialized (
    select q.id as requested_id,r.id,r.revision
    from requested q
    left join mindex_single_song.state_id_alias_cache a on a.alias=q.id
    left join mindex_single_song.records r on r.id=coalesce(a.record_id,q.id)
    where r.id is null or r.revision::text is distinct from q.revision or r.id<>q.id
  )
  select jsonb_build_object(
    'missing',(select coalesce(jsonb_agg(distinct m.requested_id),'[]'::jsonb) from matches m where m.id is null),
    'changed',(select coalesce(jsonb_agg(r.payload||jsonb_build_object('revision',r.revision) order by r.id),'[]'::jsonb)
      from mindex_single_song.records r where r.id in (select m.id from matches m))
  )
$$;
do $owner$
declare had_create boolean := has_schema_privilege('mindex_single_writer','public','CREATE');
begin
  if not had_create then grant create on schema public to mindex_single_writer; end if;
  alter function public.get_live_praise_delta_v1(jsonb) owner to mindex_single_writer;
  if not had_create then revoke create on schema public from mindex_single_writer; end if;
end $owner$;
revoke all on function public.get_live_praise_delta_v1(jsonb) from public;
grant execute on function public.get_live_praise_delta_v1(jsonb) to anon,authenticated;

-- Keep the worship row behind the existing invoker/RLS boundary. If worship
-- changed there is already a notice to show, so no Praise payload is needed.
create or replace function public.get_presenter_live_changes_v1(sid uuid, known_revision text, known_praise jsonb)
returns jsonb language sql stable security invoker set search_path=pg_catalog as $$
  select coalesce((
    select case when w.save_revision::text is distinct from $2
      then jsonb_build_object('worshipChanged',true)
      else jsonb_build_object('worshipChanged',false,'praise',public.get_live_praise_delta_v1($3)) end
    from public.mindex_worship_services w where w.id=$1
  ),jsonb_build_object('worshipChanged',true))
$$;
revoke all on function public.get_presenter_live_changes_v1(uuid,text,jsonb) from public;
grant execute on function public.get_presenter_live_changes_v1(uuid,text,jsonb) to anon,authenticated;
notify pgrst,'reload schema';
commit;
