begin;
set local lock_timeout='2s';
set local statement_timeout='12s';
lock table mindex_single_song.records in share row exclusive mode;
do $g$ begin
if (select md5(prosrc) from pg_proc where oid='public.get_praise_catalog_search_v1(text[],text)'::regprocedure) is distinct from '9b0cd2daa5e7e6cfd72b60fa6ab4f5a3' then raise exception 'search changed'; end if;
end $g$;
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
drop trigger search61 on mindex_single_song.records;
drop trigger clear61 on mindex_single_song.records;
drop function mindex_single_song.sync61();
drop view mindex_single_song.source61;
drop table mindex_single_song.search61;
commit;
