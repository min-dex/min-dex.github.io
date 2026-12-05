-- Read connected Praise IDs/revisions before fetching a changed songs group.
begin;
set local lock_timeout='2s';

do $guard$
declare canonical regprocedure := to_regprocedure('public.get_single_praise_records_v1(text[])');
begin
  if not exists (
    select 1 from pg_proc p where p.oid=canonical and p.prosecdef
      and p.proowner='mindex_single_writer'::regrole
      and strpos(p.prosrc,'where id in (select unnest(ids) union select record_id from mindex_single_song.state_id_alias_cache where alias=any(ids))')>0
  ) or not has_function_privilege('anon',canonical,'EXECUTE')
    or not has_function_privilege('authenticated',canonical,'EXECUTE') then
    raise exception 'PRAISE_READER_CONTRACT_CHANGED';
  end if;
end $guard$;

-- Match the canonical reader's union of direct IDs and all alias matches.
-- Keep the existing JSON token representation, including numeric revisions.
create function public.get_bulletin_praise_revision_keys_v1(ids text[])
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
  select coalesce(jsonb_agg(jsonb_build_array(r.id,r.revision) order by r.id),'[]'::jsonb)
  from mindex_single_song.records r
  where r.id in (select unnest(ids) union
    select record_id from mindex_single_song.state_id_alias_cache where alias=any(ids))
$$;
revoke all on function public.get_bulletin_praise_revision_keys_v1(text[]) from public;
grant execute on function public.get_bulletin_praise_revision_keys_v1(text[]) to anon,authenticated;

do $owner$
declare had_create boolean := has_schema_privilege('mindex_single_writer','public','CREATE');
  temporary_membership boolean := not pg_has_role(current_user,'mindex_single_writer','SET');
  prior_memberships jsonb;
begin
  select coalesce(jsonb_agg(to_jsonb(m) order by m.grantor),'[]'::jsonb) into prior_memberships
    from pg_auth_members m where m.roleid='mindex_single_writer'::regrole and m.member=current_user::regrole;
  if temporary_membership then
    if exists(select 1 from pg_auth_members m where m.roleid='mindex_single_writer'::regrole
        and m.member=current_user::regrole and m.grantor=current_user::regrole) then
      raise exception 'UNEXPECTED_SELF_GRANTED_WRITER_MEMBERSHIP';
    end if;
    execute format('grant mindex_single_writer to %I with set true, inherit false granted by %I',current_user,current_user);
  end if;
  if not had_create then grant create on schema public to mindex_single_writer; end if;
  alter function public.get_bulletin_praise_revision_keys_v1(text[]) owner to mindex_single_writer;
  if not had_create then revoke create on schema public from mindex_single_writer; end if;
  if temporary_membership then
    execute format('revoke mindex_single_writer from %I granted by %I',current_user,current_user);
  end if;
  if prior_memberships is distinct from (
    select coalesce(jsonb_agg(to_jsonb(m) order by m.grantor),'[]'::jsonb)
    from pg_auth_members m where m.roleid='mindex_single_writer'::regrole and m.member=current_user::regrole
  ) then raise exception 'PRAISE_READER_MEMBERSHIP_CHANGED'; end if;
end $owner$;

-- Guard the two replaced fragments and preserve the deployed RPC's signature,
-- grants and remaining source, including history and monthly projection.
do $patch$
declare definition text; body text;
  old_rows text := $old$  ), song_rows as materialized (
    select case when cardinality(ids)>0 then public.get_single_praise_records_v1(ids) else '[]'::jsonb end as native,
      (select coalesce(jsonb_agg(to_jsonb(s) order by s.id),'[]'::jsonb)
        from (select id,title,hymn_no from public.mindex_songs
          where id in (select song_id from links where praise_record_id is null)) s) as legacy
    from (select array(select distinct praise_record_id from links where praise_record_id is not null) as ids) l
$old$;
  new_rows text := $new$  ), song_rows as materialized (
    select ids, legacy, md5(jsonb_build_array(legacy, case when cardinality(ids)>0 then
      public.get_bulletin_praise_revision_keys_v1(ids) else '[]'::jsonb end)::text) as token
    from (
      select ids, (select coalesce(jsonb_agg(to_jsonb(s) order by s.id),'[]'::jsonb)
        from (select id,title,hymn_no from public.mindex_songs
          where id in (select song_id from links where praise_record_id is null)) s) as legacy
      from (select array(select distinct praise_record_id from links where praise_record_id is not null) as ids) l
    ) linked
$new$;
  old_group text := $old$    select 'songs', md5(jsonb_build_array(legacy, (
      select coalesce(jsonb_agg(jsonb_build_array(n->'id',n->'revision') order by n->>'id'),'[]'::jsonb)
      from jsonb_array_elements(native) n))::text), jsonb_build_object('native',native,'legacy',legacy)
    from song_rows$old$;
  new_group text := $new$    select 'songs', token, case when $4->>'songs' is distinct from token then
      jsonb_build_object('native',case when cardinality(ids)>0 then public.get_single_praise_records_v1(ids)
        else '[]'::jsonb end,'legacy',legacy) end
    from song_rows$new$;
begin
  select pg_get_functiondef(p.oid),p.prosrc into definition,body from pg_proc p
    where p.oid=to_regprocedure('public.get_bulletin_source_delta_v1(uuid,text,text,jsonb)')
      and not p.prosecdef and p.provolatile='s' and p.proconfig @> array['search_path=pg_catalog'];
  if definition is null
    or length(body)-length(replace(body,old_rows,''))<>length(old_rows)
    or length(body)-length(replace(body,old_group,''))<>length(old_group) then
    raise exception 'BULLETIN_SOURCE_DELTA_CONTRACT_CHANGED';
  end if;
  execute replace(replace(definition,old_rows,new_rows),old_group,new_group);
end $patch$;

notify pgrst,'reload schema';
commit;
