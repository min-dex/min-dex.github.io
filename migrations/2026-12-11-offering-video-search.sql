begin;

-- Search only rows visible under the caller's existing worship RLS policies.
create or replace function public.search_offering_videos_v1(p_query text)
returns table(title text, asset_name text, asset_url text, service_date date)
language sql stable security invoker set search_path = pg_catalog
as $$
  with input as (
    select regexp_replace(lower(normalize(left(p_query, 256), NFKC) collate "C"),
      '[^a-z0-9가-힣ᄀ-ᄒㄱ-ㆎ一-鿿]', '', 'g') as term
  ), visible as (
    select e.id, e.title as stored_title, e.config->'introSlide'->>'title' as intro_title,
      s.service_date,
      case when nullif(e.asset->>'url', '') is not null then e.asset else e.config->'asset' end as asset
    from input
    cross join public.mindex_worship_elements e
    join public.mindex_worship_sections sec on sec.id = e.section_id
    join public.mindex_worship_services s on s.id = sec.service_id
    where input.term <> '' and e.element_type = 'video' and sec.section_key = 'offering'
      and regexp_replace(coalesce(e.source_ref->>'label', ''), '[[:space:]]', '', 'g') <> '참고화면'
      and (e.source_ref->>'slotKey' in ('offering.video', 'offering.media')
        or regexp_replace(coalesce(e.source_ref->>'label', ''), '[[:space:]]', '', 'g')
          in ('봉헌영상', '어린이부봉헌영상', '봉헌찬양', '봉헌찬송', '봉헌특송'))
      and not (e.config @> '{"templateSuppressed":true}' or e.config @> '{"template_suppressed":true}'
        or e.config @> '{"hiddenInPresentation":true}' or e.config @> '{"hidden_in_presentation":true}')
      and coalesce(e.content_state->>'state', '') <> 'suppressed'
      and coalesce(e.content_state->>'status', '') <> 'suppressed'
  ), media as (
    select visible.*,
      btrim(coalesce(nullif(asset->>'name', ''), asset->>'title', '')) as name,
      btrim(coalesce(nullif(asset->>'url', ''), nullif(asset->>'path', ''), asset->>'href', '')) as url
    from visible
  ), titled as (
    select media.*, btrim(coalesce(nullif(intro_title, ''), case when known.is_hisshow
      then '문들아 머리 들어라' end, nullif(regexp_replace(name, '[.][a-z0-9]+$', '', 'i'), ''), stored_title, '')) as song,
      case when known.is_hisshow then '히즈쇼 HisShow' else '' end as aliases
    from media
    cross join lateral (select url =
      'https://tdulobbnppmpiqqxbvqy.supabase.co/storage/v1/object/public/mindex-worship-media/services/222e03ec-096e-4530-af33-d952eb23f9b7/35e6f2a3-ec9a-456d-9a28-d648e3f91a03/1792893957703-.mp4'
      as is_hisshow) known
    where url !~* '^(javascript|data):'
      and (url ~* '^(https?://|/|[.]{1,2}/)'
        or url ~* '[.](mp4|webm|mov|m4v|png|jpe?g|gif|webp|svg|pdf|mp3|m4a|wav|aac|ogg|flac)([?#].*)?$')
  ), matched as (
    select titled.*, regexp_replace(lower(normalize(song, NFKC) collate "C"),
      '[^a-z0-9가-힣ᄀ-ᄒㄱ-ㆎ一-鿿]', '', 'g') as song_key
    from titled cross join input
    where song <> '' and strpos(regexp_replace(lower(normalize(song || ' ' || name || ' ' || aliases, NFKC) collate "C"),
      '[^a-z0-9가-힣ᄀ-ᄒㄱ-ㆎ一-鿿]', '', 'g'), input.term) > 0
  ), unique_videos as (
    select distinct on (url, song_key) id, song, name, url, matched.service_date
    from matched order by url, song_key, matched.service_date desc nulls last, id
  )
  select song, coalesce(nullif(name, ''), song), url, unique_videos.service_date
  from unique_videos
  order by unique_videos.service_date desc nulls last, id
  limit 12;
$$;

revoke all on function public.search_offering_videos_v1(text) from public;
grant execute on function public.search_offering_videos_v1(text) to anon, authenticated;

commit;
