-- Missed-punch alerts (owner, 9 Dec 2026, card "Yes, alert both"): the morning after a day with a
-- clock-in or clock-out missing, the employee's phone is told, and so are the phones of the HR
-- officers who fix punches. The employee also sees it on Home and HR sees the count on the admin
-- home; those are ordinary tenant reads and need nothing here.
--
-- Three parts, in the shape the planned-announcement check set (migration 20261209090000):
--
--   * `attendance_missed_punch_alert` remembers which day and which missing punch was alerted, so
--     a day is alerted once however many API copies run: the copy whose insert wins sends. It holds
--     identifiers and a time only. Under the standard tenant policy (ADR-0030).
--   * `push_device.hr_attendance`: whether the member who registered the phone could fix punches
--     (`attendance.correct.direct`) when they registered it. Set by the API from the caller's own
--     grants at every registration, so it follows a role change at the next sign-in.
--   * `app_missed_punch_due_tenants()`: which companies have a day to alert now. Before any company
--     is in context the application role cannot see across tenants (FORCE ROW LEVEL SECURITY), so
--     one function owned by its own role answers, with tenant identifiers and nothing else.
--     `work_missed_punch_scheduler` is NOLOGIN, NOBYPASSRLS, with SELECT on three tables and
--     policies, to it alone, that show only open missing-punch exceptions, their days, and the
--     alert ledger. "Now" is the database's own clock and "morning" is 07:00 in the day's own zone,
--     so a caller cannot widen it. EXECUTE is not PUBLIC.

create table attendance_missed_punch_alert (
  id                uuid primary key default app_uuid_v7(),
  tenant_id         uuid not null,
  attendance_day_id uuid not null,
  employment_id     uuid not null,
  attendance_date   date not null,
  kind              varchar(40) not null,
  alerted_at        timestamptz(6) not null,
  created_at        timestamptz(6) not null,
  created_by        varchar(255) not null,
  updated_at        timestamptz(6) not null,
  updated_by        varchar(255) not null,
  deleted_at        timestamptz(6),
  deleted_by        varchar(255),
  version           integer not null,
  constraint attendance_missed_punch_alert_kind_check
    check (kind in ('missing_clock_in', 'missing_clock_out'))
);

create unique index attendance_missed_punch_alert_day_key
  on attendance_missed_punch_alert (tenant_id, attendance_day_id, kind);

call app_protect_table('attendance_missed_punch_alert');

comment on table attendance_missed_punch_alert is
  'Which missed clock-in or clock-out was alerted, once per day and kind. Identifiers and a time only.';

alter table push_device add column hr_attendance boolean not null default false;

comment on column push_device.hr_attendance is
  'The member could fix punches (attendance.correct.direct) when they registered this phone.';

-- Open missing punches, looked up by the morning check.
create index attendance_day_exception_missing_open_idx
  on attendance_day_exception (attendance_date, tenant_id)
  where state = 'open' and deleted_at is null
    and kind in ('missing_clock_in', 'missing_clock_out');

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'work_missed_punch_scheduler') then
    create role work_missed_punch_scheduler
      nologin nosuperuser nobypassrls nocreatedb nocreaterole noreplication;
  end if;
end $$;

-- SET (for the ownership transfer) without INHERIT, so the migration role gains no reach.
do $$ begin
  if not pg_has_role(current_user, 'work_missed_punch_scheduler', 'SET') then
    execute format(
      'grant work_missed_punch_scheduler to %I with inherit false, set true', current_user);
  end if;
exception when insufficient_privilege then
  raise exception using
    message = 'Cannot administer role work_missed_punch_scheduler.',
    detail  = 'It exists in this cluster and was created by another role, so this migration role '
              || 'holds no ADMIN option on it.',
    hint    = 'Grant it: GRANT work_missed_punch_scheduler TO <migration role> WITH ADMIN OPTION, '
              || 'INHERIT FALSE, SET TRUE. See ADR-0077.';
end $$;

grant usage on schema public to work_missed_punch_scheduler;
grant select on public.attendance_day_exception, public.attendance_day,
  public.attendance_missed_punch_alert to work_missed_punch_scheduler;

drop policy if exists attendance_missed_punch_schedule on public.attendance_day_exception;
create policy attendance_missed_punch_schedule on public.attendance_day_exception
  for select to work_missed_punch_scheduler
  using (state = 'open' and deleted_at is null
         and kind in ('missing_clock_in', 'missing_clock_out'));

drop policy if exists attendance_missed_punch_schedule on public.attendance_day;
create policy attendance_missed_punch_schedule on public.attendance_day
  for select to work_missed_punch_scheduler
  using (deleted_at is null and exists (
    select 1 from public.attendance_day_exception e
     where e.attendance_day_id = attendance_day.id
       and e.state = 'open' and e.deleted_at is null
       and e.kind in ('missing_clock_in', 'missing_clock_out')));

drop policy if exists attendance_missed_punch_schedule on public.attendance_missed_punch_alert;
create policy attendance_missed_punch_schedule on public.attendance_missed_punch_alert
  for select to work_missed_punch_scheduler
  using (deleted_at is null);

grant create on schema public to work_missed_punch_scheduler;

do $$
declare
  v_migrator text := current_user;
begin
  execute 'set role work_missed_punch_scheduler';

  create or replace function app_missed_punch_due_tenants()
    returns table (tenant_id uuid)
    language sql
    stable
    security definer
    set search_path = pg_catalog, public, pg_temp
  as $body$
    select e.tenant_id
      from public.attendance_day_exception e
      join public.attendance_day d
        on d.id = e.attendance_day_id and d.tenant_id = e.tenant_id
     where e.state = 'open'
       and e.deleted_at is null
       and e.kind in ('missing_clock_in', 'missing_clock_out')
       and e.attendance_date >= (pg_catalog.now() at time zone d.zone)::date - 2
       and e.attendance_date < (pg_catalog.now() at time zone d.zone)::date
       and pg_catalog.date_part('hour', pg_catalog.now() at time zone d.zone) >= 7
       and not exists (
         select 1 from public.attendance_missed_punch_alert a
          where a.tenant_id = e.tenant_id
            and a.attendance_day_id = e.attendance_day_id
            and a.kind = e.kind
            and a.deleted_at is null)
     group by e.tenant_id
     order by pg_catalog.min(e.attendance_date), e.tenant_id
     limit 1000
  $body$;

  comment on function app_missed_punch_due_tenants() is
    'Which tenants have a missed clock-in or clock-out from the last two days still to alert, '
    'after 07:00 in the day''s zone (owner, 9 Dec 2026). Owned by work_missed_punch_scheduler, '
    'which cannot log in. Returns identifiers, never data.';

  revoke execute on function app_missed_punch_due_tenants() from public;
  if exists (select 1 from pg_roles where rolname = 'work_app') then
    grant execute on function app_missed_punch_due_tenants() to work_app;
  end if;
  execute format(
    'grant execute on function app_missed_punch_due_tenants() to %I', v_migrator);

  execute 'reset role';
end $$;

revoke create on schema public from work_missed_punch_scheduler;
