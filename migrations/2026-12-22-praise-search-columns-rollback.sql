begin;
set local lock_timeout='2s';
do $check$ begin
  if (select md5(prosrc) from pg_proc where oid='public.get_praise_catalog_index_v1(text,text)'::regprocedure)
    is distinct from '508653a300f01d8db62120447e211f66' then raise exception 'catalog index changed'; end if;
end $check$;
create or replace function public.get_praise_catalog_index_v1(expected_epoch text, expected_manifest text)
returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
  with inventory as (
    select md5(coalesce(string_agg(id||':'||revision::text,',' order by id),'')) as manifest,
           coalesce(jsonb_agg(jsonb_build_array(id,revision) order by id),'[]'::jsonb) as entries
    from mindex_single_song.records where not catalog_deleted
  )
  select jsonb_build_object('epoch',r.epoch::text,'manifest',i.manifest,'entries',i.entries)
  from mindex_single_song.rollout r cross join inventory i
  where r.singleton and r.phase='native'
    and r.epoch::text=expected_epoch and i.manifest=expected_manifest
$$;
drop function public.get_praise_catalog_columns_v1(text[],text);
alter table mindex_single_song.search61 drop column packed;
drop function mindex_single_song.pack_search_columns(jsonb);
notify pgrst,'reload schema';
commit;
