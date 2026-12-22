-- Read-only search projection. Retain lyric text for substring and incipit searches.
begin;
set local lock_timeout='2s';
create function public.get_praise_catalog_search_v1(ids text[],expected_epoch text)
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
revoke all on function public.get_praise_catalog_search_v1(text[],text) from public;
do $grant$
declare reader name;
begin
 foreach reader in array array['anon'::name,'authenticated'::name] loop
  if not has_function_privilege(reader,'public.get_praise_catalog_records_v1(text[],text)','execute') then
   raise exception 'CATALOG_READER_NOT_GRANTED';
  end if;
  execute format('grant execute on function public.get_praise_catalog_search_v1(text[],text) to %I',reader);
 end loop;
end $grant$;
commit;
