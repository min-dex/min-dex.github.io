-- Private SQL Editor result. Export only to operator storage.
with page as (
 select relation_name r,identity_key k,stamp from mindex_cutover.dirty
 order by relation_name,identity_key limit 500
), resolved as (
 select *,case r
  when 'public.mindex_worship_services' then k->>'id'
  when 'public.mindex_worship_sections' then k->>'service_id'
  when 'public.mindex_worship_elements' then (select service_id::text from public.mindex_worship_sections where id=(k->>'section_id')::uuid)
  when 'public.mindex_worship_slides' then (select service_id::text from public.mindex_worship_sections s join public.mindex_worship_elements e on s.id=e.section_id where e.id=(k->>'element_id')::uuid)
 end sid from page
), grouped as (
 select 'public.mindex_worship_services' r,jsonb_build_object('id',sid) k,
        array_agg(stamp order by stamp) stamps,sid
 from resolved where sid is not null group by sid
 union all
 select r,k,array[stamp],sid from resolved where sid is null
), batch as materialized (
 select * from grouped order by r,k limit 32
), source as (
 select r,k,stamps,sid,((extract(epoch from statement_timestamp())*1000000)::bigint)::text as sampled,case r
  when 'public.mindex_reference_links' then (select to_jsonb(t) from public.mindex_reference_links t where id=(k->>'id')::uuid)
  when 'public.mindex_worship_import_sources' then (select to_jsonb(t) from public.mindex_worship_import_sources t where id=(k->>'id')::uuid)
  when 'public.mindex_worship_service_types' then (select to_jsonb(t) from public.mindex_worship_service_types t where id=k->>'id')
  when 'public.mindex_bulletins' then (select to_jsonb(b) from public.mindex_bulletins b where service_id=(k->>'service_id')::uuid)
  when 'public.mindex_bulletin_templates' then (select to_jsonb(t) from public.mindex_bulletin_templates t where template_key=k->>'template_key')
  when 'public.mindex_bulletin_monthly_schedules' then (select to_jsonb(m) from public.mindex_bulletin_monthly_schedules m where month=k->>'month')
  when 'mindex_single_song.records' then public.get_single_praise_records_v1(array[k->>'id'])->0
  when 'mindex_state_private.entries' then (select to_jsonb(e) from mindex_state_private.entries e where owner_hash=k->>'owner_hash' and scope=k->>'scope' and key=k->>'key')
  else case when sid is not null then public.get_worship_service_v1(sid::uuid) end
 end doc from batch
)
select replace(encode(convert_to(to_jsonb(s)::text,'UTF8'),'base64'),chr(10),'') as mindex_change_v1
from source s;
