-- Read-only inventory. Only group names, byte totals and change fingerprints leave Storage.
-- Compare before and after a future copy. This does not verify the contents of downloaded files.
with objects as (
  select case when split_part(name,'/',1) in ('services','shared','song-audio') and strpos(name,'/')>0
    then split_part(name,'/',1) else 'other' end as category,
    name, (metadata->>'size')::bigint as bytes,
    metadata->>'eTag' as etag, updated_at
  from storage.objects where bucket_id='mindex-worship-media'
)
select category, count(*) as objects, sum(bytes)::bigint as bytes, max(bytes) as largest,
  count(*) filter (where bytes is null or bytes<0 or nullif(etag,'') is null) as incomplete,
  encode(sha256(convert_to(string_agg(
    json_build_array(name,bytes,etag,extract(epoch from updated_at))::text,
    E'\n' order by name collate "C"),'UTF8')),'hex') as fingerprint
from objects group by category order by category;
