-- One bulletin schedule per civil month. Do not infer a shared value from
-- divergent department issues or rewrite existing bulletin records.
begin;

create table public.mindex_bulletin_monthly_schedules (
  month text primary key check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  events text not null check (char_length(events) <= 12000),
  revision integer not null default 1 check (revision > 0)
);

create function public.mindex_bulletin_monthly_schedule_revision()
returns trigger language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  new.revision := case when TG_OP = 'UPDATE' then old.revision + 1 else 1 end;
  return new;
end;
$$;

create trigger mindex_bulletin_monthly_schedule_revision
before insert or update on public.mindex_bulletin_monthly_schedules
for each row execute function public.mindex_bulletin_monthly_schedule_revision();

alter table public.mindex_bulletin_monthly_schedules enable row level security;
revoke all on public.mindex_bulletin_monthly_schedules from public, anon, authenticated;

-- Match the project's existing bulletin role model, including auth hardening.
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if has_table_privilege(r, 'public.mindex_bulletins', 'SELECT') then
      execute format('grant select on public.mindex_bulletin_monthly_schedules to %I', r);
      execute format('create policy %I on public.mindex_bulletin_monthly_schedules for select to %I using (true)', r || '_read', r);
    end if;
    if has_table_privilege(r, 'public.mindex_bulletins', 'INSERT') then
      execute format('grant insert (month, events) on public.mindex_bulletin_monthly_schedules to %I', r);
      execute format('create policy %I on public.mindex_bulletin_monthly_schedules for insert to %I with check (true)', r || '_insert', r);
    end if;
    if has_table_privilege(r, 'public.mindex_bulletins', 'UPDATE') then
      execute format('grant update (events) on public.mindex_bulletin_monthly_schedules to %I', r);
      execute format('create policy %I on public.mindex_bulletin_monthly_schedules for update to %I using (true) with check (true)', r || '_update', r);
    end if;
  end loop;
end;
$$;

notify pgrst, 'reload schema';
commit;
