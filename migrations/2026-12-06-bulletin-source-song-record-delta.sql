-- Transport only changed canonical Praise records when the client supplies songRevisions.
begin;
set local lock_timeout='2s';

do $guard$
begin
  if not exists(select 1 from pg_proc p
    where p.oid=to_regprocedure('public.get_bulletin_praise_revision_keys_v1(text[])')
      and p.prosecdef and p.proowner='mindex_single_writer'::regrole) then
    raise exception 'BULLETIN_PRAISE_REVISION_READER_REQUIRED';
  end if;
end $guard$;

-- The manifest already resolved aliases. Reading exact IDs avoids expanding
-- another record's historical alias when it equals a requested canonical ID.
create function public.get_bulletin_praise_records_exact_v1(ids text[])
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
  select coalesce(jsonb_agg(r.payload||jsonb_build_object('revision',r.revision) order by r.id),'[]'::jsonb)
  from mindex_single_song.records r where r.id=any(ids)
$$;
revoke all on function public.get_bulletin_praise_records_exact_v1(text[]) from public;
grant execute on function public.get_bulletin_praise_records_exact_v1(text[]) to anon,authenticated;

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
  alter function public.get_bulletin_praise_records_exact_v1(text[]) owner to mindex_single_writer;
  if not had_create then revoke create on schema public from mindex_single_writer; end if;
  if temporary_membership then
    execute format('revoke mindex_single_writer from %I granted by %I',current_user,current_user);
  end if;
  if prior_memberships is distinct from (
    select coalesce(jsonb_agg(to_jsonb(m) order by m.grantor),'[]'::jsonb)
    from pg_auth_members m where m.roleid='mindex_single_writer'::regrole and m.member=current_user::regrole
  ) then raise exception 'PRAISE_READER_MEMBERSHIP_CHANGED'; end if;
end $owner$;

-- Keep the v1 signature and whole-group result for clients without the map.
do $patch$
declare definition text; body text;
  old_rows text := $old$    select ids, legacy, md5(jsonb_build_array(legacy, case when cardinality(ids)>0 then
      public.get_bulletin_praise_revision_keys_v1(ids) else '[]'::jsonb end)::text) as token
    from (
      select ids, (select coalesce(jsonb_agg(to_jsonb(s) order by s.id),'[]'::jsonb)
        from (select id,title,hymn_no from public.mindex_songs
          where id in (select song_id from links where praise_record_id is null)) s) as legacy
      from (select array(select distinct praise_record_id from links where praise_record_id is not null) as ids) l
    ) linked$old$;
  new_rows text := $new$    select ids, legacy,
      case when cardinality(ids)>0 then public.get_bulletin_praise_revision_keys_v1(ids)
        else '[]'::jsonb end as revisions
    from (
      select ids, (select coalesce(jsonb_agg(to_jsonb(s) order by s.id),'[]'::jsonb)
        from (select id,title,hymn_no from public.mindex_songs
          where id in (select song_id from links where praise_record_id is null)) s) as legacy
      from (select array(select distinct praise_record_id from links where praise_record_id is not null) as ids) l
    ) linked
  ), song_tokens as materialized (
    select ids,legacy,revisions,md5(jsonb_build_array(legacy,revisions)::text) as token from song_rows$new$;
  old_group text := $old$    select 'songs', token, case when $4->>'songs' is distinct from token then
      jsonb_build_object('native',case when cardinality(ids)>0 then public.get_single_praise_records_v1(ids)
        else '[]'::jsonb end,'legacy',legacy) end
    from song_rows$old$;
  new_group text := $new$    select 'songs', token, case when $4->>'songs' is distinct from token then
      case when jsonb_typeof($4->'songRevisions')='object' then jsonb_build_object(
        'native', public.get_bulletin_praise_records_exact_v1(array(
          select entry->>0 from jsonb_array_elements(revisions) k(entry)
          where ($4->'songRevisions')->(entry->>0) is distinct from entry->1
        )), 'revisions',revisions,'legacy',legacy)
      else jsonb_build_object('native',case when cardinality(ids)>0 then public.get_single_praise_records_v1(ids)
        else '[]'::jsonb end,'legacy',legacy) end end
    from song_tokens$new$;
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
