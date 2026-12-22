begin;
set local lock_timeout='2s';
do $guard$
begin
  if (select md5(prosrc) from pg_proc where oid='public.get_praise_catalog_search_v1(text[],text)'::regprocedure) is distinct from '86e87f1c39013f66125944e04de47300' then
    raise exception 'Unexpected search function body';
  end if;
end $guard$;
create or replace function public.get_praise_catalog_search_v1(ids text[],expected_epoch text)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
  select (
    select coalesce(jsonb_agg(
      (r.payload - array['provenance','content']) || jsonb_build_object(
        'revision',r.revision,'searchOnly',true,
        'content',jsonb_set((r.payload->'content') - 'hymn_structure','{forms}',(
            select coalesce(jsonb_agg(f - array['song_id','_localId','import_source'] order by n),'[]'::jsonb)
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
