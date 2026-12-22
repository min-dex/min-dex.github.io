begin;
set local lock_timeout='2s';
do $check$ begin
  if (select md5(prosrc) from pg_proc where oid='public.get_praise_catalog_index_v1(text,text)'::regprocedure)
    is distinct from '17e5c4fbc4c04be722ca2e6d8e046953' then raise exception 'catalog index changed'; end if;
end $check$;
-- Each fragment is produced by PostgreSQL JSON serialization, never by concatenating user input.
create function mindex_single_song.pack_search_columns(w jsonb)
returns text[] language sql immutable security invoker set search_path=pg_catalog as $$
  select case when jsonb_typeof(w->'metadata')='object' and
    coalesce(bool_and(coalesce(jsonb_typeof(f->'id')='string' and jsonb_typeof(f->'lyrics')='string',false)),true)
  then array[
    (w-array['metadata','content'])::text, (w->'metadata')::text, ((w->'content')-'forms')::text,
    coalesce(json_agg(f-array['id','lyrics'] order by pos)::text,'[]'),
    coalesce(json_agg(f->'id' order by pos)::text,'[]'),
    coalesce(json_agg(f->'lyrics' order by pos)::text,'[]')
  ] end from jsonb_array_elements(w#>'{content,forms}') with ordinality forms(f,pos)
$$;
revoke all on function mindex_single_song.pack_search_columns(jsonb) from public;
alter table mindex_single_song.search61 add column packed text[]
  generated always as (mindex_single_song.pack_search_columns(wire)) stored;

create function public.get_praise_catalog_columns_v1(ids text[], expected_epoch text)
returns json language sql stable security definer set search_path=pg_catalog as $$
  select (
    select case when bool_and(packed is not null)
      then ('[[' || string_agg(packed[1],',' order by id) || '],[' ||
                    string_agg(packed[2],',' order by id) || '],[' ||
                    string_agg(packed[3],',' order by id) || '],[' ||
                    string_agg(packed[4],',' order by id) || '],[' ||
                    string_agg(packed[5],',' order by id) || '],[' ||
                    string_agg(packed[6],',' order by id) || ']]')::json
      else json_build_object('rows',public.get_praise_catalog_search_v1(ids,expected_epoch)) end
    from mindex_single_song.search61 where id=any(ids)
  ) from mindex_single_song.rollout where singleton and phase='native'
    and epoch::text=expected_epoch and cardinality(ids) between 1 and 200
$$;
revoke all on function public.get_praise_catalog_columns_v1(text[],text) from public;
do $grant$
declare reader text;
begin
  foreach reader in array array['anon','authenticated'] loop
    if not has_function_privilege(reader,'public.get_praise_catalog_search_v1(text[],text)','execute') then
      raise exception 'reader mismatch';
    end if;
    execute format('grant execute on function public.get_praise_catalog_columns_v1(text[],text) to %I',reader);
  end loop;
end $grant$;
create or replace function public.get_praise_catalog_index_v1(expected_epoch text, expected_manifest text)
returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
  with inventory as (
    select md5(coalesce(string_agg(id||':'||revision::text,',' order by id),'')) as manifest,
           coalesce(jsonb_agg(jsonb_build_array(id,revision) order by id),'[]'::jsonb) as entries
    from mindex_single_song.records where not catalog_deleted
  )
  select jsonb_build_object('searchColumns',1,'epoch',r.epoch::text,'manifest',i.manifest,'entries',i.entries)
  from mindex_single_song.rollout r cross join inventory i
  where r.singleton and r.phase='native'
    and r.epoch::text=expected_epoch and i.manifest=expected_manifest
$$;
notify pgrst,'reload schema';
commit;
