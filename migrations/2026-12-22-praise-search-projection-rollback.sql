begin;
set local lock_timeout='2s';
do $guard$
begin
  if (select md5(prosrc) from pg_proc where oid='public.get_praise_catalog_search_v1(text[],text)'::regprocedure) is distinct from 'ab6de38c3cab12e584903d446640c149' then
    raise exception 'Unexpected search function body';
  end if;
end $guard$;
create or replace function public.get_praise_catalog_search_v1(ids text[],expected_epoch text)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
  select (
    select coalesce(jsonb_agg(
      (r.payload - 'provenance' - 'content') || jsonb_build_object(
        'revision',r.revision,'searchOnly',true,
        'content',((r.payload->'content') - 'hymn_structure' - 'forms') ||
          jsonb_build_object('forms',(
            select coalesce(jsonb_agg(f - 'song_id' - '_localId' - 'import_source' order by n),'[]'::jsonb)
            from jsonb_array_elements(coalesce(nullif(r.payload#>'{content,forms}','null'::jsonb),'[]'::jsonb))
              with ordinality u(f,n)
          ))
      ) order by r.id),'[]'::jsonb)
    from mindex_single_song.records r
    where r.id=any(ids) and not r.catalog_deleted
  )
  from mindex_single_song.rollout s
  where s.singleton and s.phase='native' and s.epoch::text=expected_epoch
    and cardinality(ids) between 1 and 200
$$;
commit;
