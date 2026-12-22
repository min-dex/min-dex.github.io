-- Isolated test database only. No grants, changes to existing RPCs or production DDL.
create view mindex_single_song.brief_source with (security_invoker=true) as
-- Positional wire fields are decoded in expandBriefRow, never persisted as-is.
select r.id, json_build_array(
  r.id,r.revision,
  json_build_array(m.title,m.subtitle,m.original_title,m.hymn_no,m.scripture,
                   m.praise_types,m.metadata,m.related_song_ids),
  r.payload->'legacy',r.payload->'relations',coalesce(r.payload->'previousIds','[]'::jsonb),
  json_build_array(v.name,v.curated_version_name,v.version_label,v.raw_section_name,
                   v.output_title,v.hymn_no,v.praise_types,v.metadata),
  case when jsonb_typeof(r.payload#>'{content,audio_set}')='object' then
    json_build_object('audioUrl',r.payload#>'{content,audio_set,audioUrl}',
                      'audioFingerprint',r.payload#>'{content,audio_set,audioFingerprint}',
                      'duration',r.payload#>'{content,audio_set,duration}')
  end,(
    select coalesce(json_agg(json_build_array(
      f->'id',f->'part_type',f->'part_number',f->'part_variant',
      f->'label',f->'lyrics',f->'review_status'
    ) order by n),'[]'::json)
    from jsonb_array_elements(coalesce(nullif(r.payload#>'{content,forms}','null'::jsonb),'[]'::jsonb))
      with ordinality parts(f,n)
  )
) as wire
from mindex_single_song.records r
cross join lateral jsonb_to_record(r.payload->'metadata') m(
  title text,subtitle text,original_title text,hymn_no jsonb,scripture jsonb,
  praise_types jsonb,metadata jsonb,related_song_ids jsonb)
cross join lateral jsonb_to_record(r.payload->'content') v(
  name text,curated_version_name text,version_label text,raw_section_name text,
  output_title text,hymn_no jsonb,praise_types jsonb,metadata jsonb)
where not r.catalog_deleted;

create function public.get_praise_catalog_brief_v1(ids text[], expected_epoch text)
returns json language sql stable security invoker set search_path=pg_catalog as $$
  select (
    select coalesce(json_agg(r.wire order by r.id),'[]'::json)
    from mindex_single_song.brief_source r
    where r.id=any(ids)
  )
  from mindex_single_song.rollout s
  where s.singleton and s.phase='native' and s.epoch::text=expected_epoch
    and cardinality(ids) between 1 and 200
$$;
revoke all on function public.get_praise_catalog_brief_v1(text[],text) from public;

-- Cold catalog: compute the count, revision manifest and index in one scan.
-- Match the existing storage status contract, including deleted-row exclusion.
create function public.get_praise_catalog_boot_v1()
returns json language sql stable security invoker set search_path=pg_catalog as $$
  with inventory as (
    select count(*) as total,
           md5(coalesce(string_agg(id||':'||revision::text,',' order by id),'')) as manifest,
           json_agg(json_build_array(id,revision) order by id) as entries
    from mindex_single_song.records where not catalog_deleted
  )
  select json_build_object(
    'status',json_build_object('protocol',1,'idFormat','4-4-4-4','catalogIndex',1,
      'phase',r.phase,'epoch',r.epoch::text,'recordCount',i.total,'manifest',i.manifest),
    'index',case when r.phase='native' and i.total>400 then
      json_build_object('epoch',r.epoch::text,'manifest',i.manifest,'entries',i.entries,'brief',1)
    end)
  from mindex_single_song.rollout r cross join inventory i where r.singleton
$$;
revoke all on function public.get_praise_catalog_boot_v1() from public;
