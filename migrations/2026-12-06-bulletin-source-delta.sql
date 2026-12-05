-- Unapplied. Keep existing table policies and canonical aggregate/praise readers.
begin;
create or replace function public.get_bulletin_source_delta_v1(
  service_id uuid, events_month text, roster_month text, known jsonb
) returns jsonb
language sql stable security invoker set search_path=pg_catalog
as $$
  with target as materialized (
    select id, service_type_id, service_date, save_revision, updated_at,
      date_trunc('month', service_date::timestamp)::date as service_month
    from public.mindex_worship_services where id=$1
  ), months as (
    select t.*,
      case when $2 ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' and left($2,4)<>'0000'
        then ($2||'-01')::date else service_month end as events_date,
      case when $3 ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' and left($3,4)<>'0000'
        then ($3||'-01')::date else service_month end as roster_date
    from target t
  ), bounds as materialized (
    select *, least(service_month,events_date,roster_date) as start_date,
      (greatest(service_month,events_date,roster_date)+interval '1 month 6 days')::date as end_date
    from months
  ), links as materialized (
    select e.praise_record_id, e.song_id, e.scripture_id
    from bounds b join public.mindex_worship_sections s on s.service_id=b.id
    join public.mindex_worship_elements e on e.section_id=s.id
  ), song_rows as materialized (
    select case when cardinality(ids)>0 then public.get_single_praise_records_v1(ids) else '[]'::jsonb end as native,
      (select coalesce(jsonb_agg(to_jsonb(s) order by s.id),'[]'::jsonb)
        from (select id,title,hymn_no from public.mindex_songs
          where id in (select song_id from links where praise_record_id is null)) s) as legacy
    from (select array(select distinct praise_record_id from links where praise_record_id is not null) as ids) l
  ), history_rows as materialized (
    select w.id,w.service_date as date,b.revision,b.updated_at
    from bounds t join public.mindex_worship_services w on w.service_type_id=t.service_type_id and w.id<>t.id
    join public.mindex_bulletins b on b.service_id=w.id
  ), history_token as (
    select md5(coalesce(jsonb_agg(to_jsonb(h) order by h.id),'[]'::jsonb)::text) as token from history_rows h
  ), projected as (
    select 'scriptures' as key, coalesce(jsonb_agg(to_jsonb(r) order by r.id),'[]'::jsonb) as payload
    from (select id, reference from public.mindex_scriptures where id in (select scripture_id from links)) r
    union all
    select 'calendar', coalesce(jsonb_agg(to_jsonb(r) order by r.date,r.id),'[]'::jsonb)
    from (select c.id,c.date,c.liturgical,c.note,c.church_schedule,c.young_adult_prayer,c.children_prayer,c.youth_prayer
      from bounds b join public.mindex_sunday_calendar c on c.date between b.start_date and b.end_date) r
    union all
    select 'services', coalesce(jsonb_agg(to_jsonb(r) order by r.service_date,r.id),'[]'::jsonb)
    from (select w.id,w.service_type_id,w.service_date,w.title,w.service_alias,
      jsonb_strip_nulls(jsonb_build_object('no_gathering',w.source_ref->'no_gathering',
        'no_gathering_reason',w.source_ref->'no_gathering_reason','friday_template',w.source_ref->'friday_template')) as source_ref
      from bounds b join public.mindex_worship_services w on w.service_date between b.start_date and b.end_date) r
    union all
    select 'monthly', coalesce((select to_jsonb(m) from
      (select s.month,s.events,s.revision from bounds b join public.mindex_bulletin_monthly_schedules s
        on s.month=to_char(b.events_date,'YYYY-MM')) m),'null'::jsonb)
  ), aggregate_token as (
    select id, jsonb_build_array(save_revision,updated_at)::text as token from target
  ), groups as (
    select key,md5(payload::text) as token,payload from projected
    union all
    select 'songs', md5(jsonb_build_array(legacy, (
      select coalesce(jsonb_agg(jsonb_build_array(n->'id',n->'revision') order by n->>'id'),'[]'::jsonb)
      from jsonb_array_elements(native) n))::text), jsonb_build_object('native',native,'legacy',legacy)
    from song_rows
    union all
    select 'history', token, case when $4->>'history' is distinct from token then (
      select coalesce(jsonb_agg(jsonb_build_object('id',h.id,'date',h.date,
        'content',jsonb_build_object('fields', coalesce((
          select jsonb_object_agg(f.key,f.value)
          from jsonb_each(case when jsonb_typeof(b.content->'fields')='object' then b.content->'fields' else '{}'::jsonb end) f
          where f.key in ('brand','church','notices','staff','motto','verse','website','address','meeting',
            'welcome','issue','eventsText','monthlyTheme')
        ),'{}'::jsonb)) ||
        (case when b.content ? 'reuse' then jsonb_build_object('reuse',b.content->'reuse') else '{}'::jsonb end) ||
        (case when b.content ? 'eventsMonth' then jsonb_build_object('eventsMonth',b.content->'eventsMonth') else '{}'::jsonb end)
      ) order by h.id),'[]'::jsonb)
      from history_rows h join public.mindex_bulletins b on b.service_id=h.id
    ) end from history_token
    union all
    select 'aggregate', token, case when $4->>'aggregate' is distinct from token then public.get_worship_service_v1(id) end
    from aggregate_token
  )
  select case when exists(select 1 from target) then jsonb_build_object(
    'tokens', jsonb_object_agg(key,token),
    'changed', coalesce(jsonb_object_agg(key,payload) filter (where $4->>key is distinct from token),'{}'::jsonb)
  ) end
  from groups
$$;
revoke all on function public.get_bulletin_source_delta_v1(uuid,text,text,jsonb) from public;
grant execute on function public.get_bulletin_source_delta_v1(uuid,text,text,jsonb) to anon,authenticated;
notify pgrst,'reload schema';
commit;
