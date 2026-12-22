-- Isolated PostgreSQL benchmark only. Install after praise-catalog-brief.sql.
begin;
lock table mindex_single_song.records in share row exclusive mode;
create table mindex_single_song.brief_cache (
  id text primary key references mindex_single_song.records(id) on delete cascade on update cascade,
  wire json not null
);
revoke all on mindex_single_song.brief_cache from public;
insert into mindex_single_song.brief_cache select id,wire from mindex_single_song.brief_source;

create function mindex_single_song.refresh_brief() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $$
begin
  if tg_op='UPDATE' and old.id=new.id and old.revision=new.revision
     and old.catalog_deleted=new.catalog_deleted and old.payload=new.payload then
    return null;
  end if;
  if tg_op='UPDATE' and old.id<>new.id then
    delete from mindex_single_song.brief_cache where id=old.id;
  end if;
  if new.catalog_deleted then
    delete from mindex_single_song.brief_cache where id=new.id;
  else
    insert into mindex_single_song.brief_cache
    select id,wire from mindex_single_song.brief_source where id=new.id
    on conflict (id) do update set wire=excluded.wire;
  end if;
  return null;
end
$$;
revoke all on function mindex_single_song.refresh_brief() from public;
create trigger refresh_brief after insert or update on mindex_single_song.records
for each row execute function mindex_single_song.refresh_brief();

create function public.get_praise_catalog_cached_v1(ids text[], expected_epoch text)
returns json language sql stable security invoker set search_path=pg_catalog as $$
  select (select coalesce(json_agg(c.wire order by c.id),'[]'::json)
          from mindex_single_song.brief_cache c where c.id=any(ids))
  from mindex_single_song.rollout s
  where s.singleton and s.phase='native' and s.epoch::text=expected_epoch
    and cardinality(ids) between 1 and 200
$$;
revoke all on function public.get_praise_catalog_cached_v1(text[],text) from public;
commit;
