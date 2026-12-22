begin;
set local lock_timeout='2s';
set local statement_timeout='12s';
lock table mindex_single_song.records in share row exclusive mode;
do $g$ begin
if (select md5(prosrc) from pg_proc where oid='public.get_praise_catalog_search_v1(text[],text)'::regprocedure) is distinct from 'ab6de38c3cab12e584903d446640c149' then raise exception 'search changed'; end if;
end $g$;
create table mindex_single_song.search61(id text primary key,wire jsonb not null);
alter table mindex_single_song.search61 enable row level security;
revoke all on mindex_single_song.search61 from public,anon,authenticated;
create view mindex_single_song.source61 with (security_invoker=true) as
select r.id,(r.payload-array['provenance','content'])||jsonb_build_object('revision',r.revision,'searchOnly',true,'content',jsonb_set((r.payload->'content')-'hymn_structure','{forms}',(select coalesce(jsonb_agg(f-array['song_id','_localId','import_source'] order by n),'[]'::jsonb) from jsonb_array_elements(coalesce(nullif(r.payload#>'{content,forms}','null'::jsonb),'[]'::jsonb)) with ordinality u(f,n)))) wire from mindex_single_song.records r where not r.catalog_deleted;
revoke all on mindex_single_song.source61 from public,anon,authenticated;
insert into mindex_single_song.search61 select * from mindex_single_song.source61;
create function mindex_single_song.sync61() returns trigger language plpgsql security definer set search_path=pg_catalog as $f$
begin
if tg_relid<>'mindex_single_song.records'::regclass then raise exception 'wrong table'; end if;
if tg_op='TRUNCATE' then delete from mindex_single_song.search61; return null; end if;
if tg_op='DELETE' then delete from mindex_single_song.search61 where id=old.id; return null; end if;
if tg_op='UPDATE' then
if old.id<>new.id then delete from mindex_single_song.search61 where id=old.id;
elsif old.revision=new.revision and old.catalog_deleted=new.catalog_deleted and old.payload=new.payload then return null; end if;
end if;
if new.catalog_deleted then delete from mindex_single_song.search61 where id=new.id;
else insert into mindex_single_song.search61 select * from mindex_single_song.source61 where id=new.id on conflict(id) do update set wire=excluded.wire;
end if;
return null;
end $f$;
revoke all on function mindex_single_song.sync61() from public,anon,authenticated;
create trigger search61 after insert or update or delete on mindex_single_song.records for each row execute function mindex_single_song.sync61();
create trigger clear61 after truncate on mindex_single_song.records for each statement execute function mindex_single_song.sync61();
do $v$ declare e text; b text[];
begin
select epoch::text into strict e from mindex_single_song.rollout where singleton and phase='native';
for b in select array_agg(id order by id) from (select id,(row_number() over(order by id)-1)/200 k from mindex_single_song.records where not catalog_deleted) r group by k loop
if public.get_praise_catalog_search_v1(b,e) is distinct from (select jsonb_agg(wire order by id) from mindex_single_song.search61 where id=any(b)) then raise exception 'mismatch'; end if;
end loop;
end $v$;
create or replace function public.get_praise_catalog_search_v1(ids text[],expected_epoch text) returns jsonb language sql stable security definer set search_path=pg_catalog as $$
select (select coalesce(jsonb_agg(wire order by id),'[]'::jsonb) from mindex_single_song.search61 where id=any(ids)) from mindex_single_song.rollout where singleton and phase='native' and epoch::text=expected_epoch and cardinality(ids) between 1 and 200
$$;
commit;
