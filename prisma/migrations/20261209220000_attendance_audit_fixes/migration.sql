-- Attendance fixes from the independent attendance audit (owner, 9 Dec 2026: "Fix everything in
-- the report"). Five parts:
--
--   * `attendance_policy`: the rules the calculation now reads. Unpunched unpaid breaks are
--     deducted unless a tenant pays through them; an interval longer than `max_interval_minutes`
--     is not counted; overtime may be rounded on its own; daily and weekly limits and a night
--     window where a tenant (or the Jordan pack) sets them; how far back an offline or imported
--     punch is still taken at its own time. Every existing policy gets the defaults the code uses.
--   * `attendance_day`: the unrounded worked minutes and the minutes inside the night window.
--     Existing days take their rounded figure as their raw one until recalculated (the calculation
--     version moved to 2, so every unlocked day is recalculated on the next run).
--   * `attendance_day_exception`: four new kinds (missing break end, daily and weekly limit,
--     worked on leave).
--   * `attendance_payable_snapshot`: raw, night, rest-day and holiday minutes, and one line per day
--     (`day_lines`), so Payroll can price rest-day and holiday work and a dispute can be settled
--     day by day. Frozen snapshots get zeros and an empty list.
--   * `attendance_time_event` is immutable in the database too, not only by having no update
--     method: an UPDATE of a recorded fact or a DELETE is refused by a trigger.
--   * `app_attendance_housekeeping_tenants()`: which companies have a published attendance policy,
--     for the hourly housekeeping (open the days nobody punched on, recalculate stale days). Same
--     shape as `app_missed_punch_due_tenants()` (migration 20261209160000): a NOLOGIN role that
--     sees only published policies, identifiers out, EXECUTE not PUBLIC.

alter table attendance_policy
  add column deduct_unpunched_breaks   boolean not null default true,
  add column max_interval_minutes      integer not null default 960,
  add column overtime_rounding_minutes integer not null default 0,
  add column overtime_rounding_mode    varchar(16) not null default 'none',
  add column daily_limit_minutes       integer,
  add column weekly_limit_minutes      integer,
  add column week_starts_on            smallint not null default 6,
  add column night_start_local         varchar(5),
  add column night_end_local           varchar(5),
  add column offline_backlog_hours     integer not null default 168,
  add constraint attendance_policy_audit_rules_check
    check (max_interval_minutes between 60 and 1440
           and overtime_rounding_minutes between 0 and 60
           and overtime_rounding_mode in ('none', 'nearest', 'down', 'up')
           and (daily_limit_minutes is null or daily_limit_minutes between 1 and 1440)
           and (weekly_limit_minutes is null or weekly_limit_minutes between 1 and 10080)
           and week_starts_on between 0 and 6
           and offline_backlog_hours between 0 and 744),
  add constraint attendance_policy_night_window_check
    check ((night_start_local is null) = (night_end_local is null)
           and (night_start_local is null or night_start_local ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
           and (night_end_local is null or night_end_local ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'));

alter table attendance_day
  add column raw_worked_minutes integer not null default 0,
  add column night_minutes      integer not null default 0;

update attendance_day set raw_worked_minutes = worked_minutes where raw_worked_minutes = 0;

alter table attendance_day
  add constraint attendance_day_raw_night_check
    check (raw_worked_minutes >= 0 and night_minutes >= 0);

alter table attendance_day_exception drop constraint attendance_day_exception_kind_check;
alter table attendance_day_exception
  add constraint attendance_day_exception_kind_check
    check (kind in ('missing_clock_in', 'missing_clock_out', 'late_arrival', 'early_departure',
                    'absence_pending_explanation', 'absent_unexplained', 'unscheduled_attendance',
                    'rest_day_work', 'holiday_work', 'duplicate_punch', 'invalid_punch',
                    'clock_skew', 'overtime_candidate', 'undertime',
                    'late_event_after_approval', 'missing_break_end', 'daily_limit_exceeded',
                    'weekly_limit_exceeded', 'worked_on_leave'));

alter table attendance_payable_snapshot
  add column raw_worked_minutes      integer not null default 0,
  add column night_minutes           integer not null default 0,
  add column rest_day_worked_minutes integer not null default 0,
  add column holiday_worked_minutes  integer not null default 0,
  add column day_lines               jsonb not null default '[]',
  add constraint attendance_payable_snapshot_day_lines_check
    check (jsonb_typeof(day_lines) = 'array');

comment on column attendance_payable_snapshot.day_lines is
  'One object per attendance day in the period, in date order: kind, state, minutes by bucket, digest.';
comment on column attendance_payable_snapshot.unpaid_minutes is
  'Unpaid BREAK minutes. Not absence: Payroll deducts absence_minutes (attendance audit C-2).';

-- A recorded punch is a fact. A correction inserts a new event that supersedes it.
create or replace function attendance_time_event_immutable() returns trigger
  language plpgsql
  set search_path = pg_catalog, public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    raise exception using
      errcode = '55000',
      message = 'attendance_time_event rows are never deleted. Supersede the event instead.';
  end if;
  -- Every column is a fact except the row's bookkeeping. Compared as a whole, so a column added
  -- later is frozen by default (security review L-1: deleted_at, captured_offline, zone and the rest).
  if (to_jsonb(new) - array['latitude', 'longitude', 'location_accuracy_metres',
                            'updated_at', 'updated_by', 'version'])
     is distinct from
     (to_jsonb(old) - array['latitude', 'longitude', 'location_accuracy_metres',
                            'updated_at', 'updated_by', 'version']) then
    raise exception using
      errcode = '55000',
      message = 'attendance_time_event facts are immutable. Supersede the event instead.';
  end if;
  -- Where a punch was made may be erased (retention), never moved.
  if (new.latitude is not null and new.latitude is distinct from old.latitude)
     or (new.longitude is not null and new.longitude is distinct from old.longitude)
     or (new.location_accuracy_metres is not null
         and new.location_accuracy_metres is distinct from old.location_accuracy_metres) then
    raise exception using
      errcode = '55000',
      message = 'attendance_time_event location may only be erased, never changed.';
  end if;
  return new;
end;
$$;

create trigger attendance_time_event_immutable
  before update or delete on attendance_time_event
  for each row execute function attendance_time_event_immutable();

-- The housekeeping's cross-company read.
create index if not exists attendance_policy_published_idx
  on attendance_policy (tenant_id)
  where status = 'published' and deleted_at is null;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'work_attendance_housekeeper') then
    create role work_attendance_housekeeper
      nologin nosuperuser nobypassrls nocreatedb nocreaterole noreplication;
  end if;
end $$;

do $$ begin
  if not pg_has_role(current_user, 'work_attendance_housekeeper', 'SET') then
    execute format(
      'grant work_attendance_housekeeper to %I with inherit false, set true', current_user);
  end if;
exception when insufficient_privilege then
  raise exception using
    message = 'Cannot administer role work_attendance_housekeeper.',
    detail  = 'It exists in this cluster and was created by another role, so this migration role '
              || 'holds no ADMIN option on it.',
    hint    = 'Grant it: GRANT work_attendance_housekeeper TO <migration role> WITH ADMIN OPTION, '
              || 'INHERIT FALSE, SET TRUE. See ADR-0077.';
end $$;

grant usage on schema public to work_attendance_housekeeper;
grant select on public.attendance_policy to work_attendance_housekeeper;

drop policy if exists attendance_housekeeping on public.attendance_policy;
create policy attendance_housekeeping on public.attendance_policy
  for select to work_attendance_housekeeper
  using (status = 'published' and deleted_at is null);

grant create on schema public to work_attendance_housekeeper;

do $$
declare
  v_migrator text := current_user;
begin
  execute 'set role work_attendance_housekeeper';

  create or replace function app_attendance_housekeeping_tenants()
    returns table (tenant_id uuid)
    language sql
    stable
    security definer
    set search_path = pg_catalog, public, pg_temp
  as $body$
    select p.tenant_id
      from public.attendance_policy p
     where p.status = 'published'
       and p.deleted_at is null
     group by p.tenant_id
     order by p.tenant_id
     limit 5000
  $body$;

  comment on function app_attendance_housekeeping_tenants() is
    'Which tenants have a published attendance policy, for the hourly attendance housekeeping '
    '(attendance audit, 9 Dec 2026). Owned by work_attendance_housekeeper, which cannot log in. '
    'Returns identifiers, never data.';

  revoke execute on function app_attendance_housekeeping_tenants() from public;
  if exists (select 1 from pg_roles where rolname = 'work_app') then
    grant execute on function app_attendance_housekeeping_tenants() to work_app;
  end if;
  execute format(
    'grant execute on function app_attendance_housekeeping_tenants() to %I', v_migrator);

  execute 'reset role';
end $$;

revoke create on schema public from work_attendance_housekeeper;
