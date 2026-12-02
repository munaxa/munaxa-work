-- Work sites and the clock-in area check (ADR-0084, owner decision 2 Dec 2026).
--
-- A company may name its work sites, each a centre and a radius. Where at least one is active, an
-- employee's own clock-in and clock-out (the Munaxa Work app) must be made
-- inside a site, or it is refused. A site rule holds one employment to one named site, or marks it
-- remote (not checked). An employment with no rule may use any active site.
--
-- Clocks, imports and an administrator's entries are not checked. Nothing here records where a
-- person was: the punch's own location evidence is unchanged (ADR-0055), and these tables hold
-- only places a company drew and how each person is checked.

create table attendance_work_site (
  id            uuid primary key default app_uuid_v7(),
  tenant_id     uuid not null,
  name          varchar(120) not null,
  latitude      numeric(9, 6) not null,
  longitude     numeric(9, 6) not null,
  radius_metres integer not null,
  active        boolean not null,
  metadata      jsonb not null default '{}',
  created_at    timestamptz(6) not null,
  created_by    varchar(255) not null,
  updated_at    timestamptz(6) not null,
  updated_by    varchar(255) not null,
  deleted_at    timestamptz(6),
  deleted_by    varchar(255),
  version       integer not null,
  constraint attendance_work_site_name_check check (length(btrim(name)) > 0),
  constraint attendance_work_site_place_check
    check (latitude between -90 and 90 and longitude between -180 and 180),
  constraint attendance_work_site_radius_check check (radius_metres between 50 and 5000)
);

create index attendance_work_site_tenant_idx on attendance_work_site (tenant_id)
  where deleted_at is null;

create table attendance_site_rule (
  id            uuid primary key default app_uuid_v7(),
  tenant_id     uuid not null,
  employment_id uuid not null,
  mode          varchar(16) not null,
  -- No foreign key: the site is checked in this tenant by the handler, and removing a site
  -- removes the rules that named it in the same transaction.
  site_id       uuid,
  metadata      jsonb not null default '{}',
  created_at    timestamptz(6) not null,
  created_by    varchar(255) not null,
  updated_at    timestamptz(6) not null,
  updated_by    varchar(255) not null,
  deleted_at    timestamptz(6),
  deleted_by    varchar(255),
  version       integer not null,
  constraint attendance_site_rule_mode_check check (mode in ('site', 'remote')),
  constraint attendance_site_rule_site_check check ((mode = 'site') = (site_id is not null))
);

-- One standing rule per employment.
create unique index attendance_site_rule_employment_key
  on attendance_site_rule (tenant_id, employment_id)
  where deleted_at is null;

-- Row-level security (ADR-0030): both tables carry tenant_id and take the standard policy.
call app_protect_table('attendance_work_site');
call app_protect_table('attendance_site_rule');

comment on table attendance_work_site is
  'A place a company drew for the clock-in check: a centre and a radius. Read only by that check and the screen that sets it up (ADR-0084).';
comment on table attendance_site_rule is
  'How one employment is checked at clock-in: held to one site, or remote (not checked). No row: any active site (ADR-0084).';

-- Owner decision 2 Dec 2026, "keep only the site name": a punch that passed the area check keeps
-- which site it was made at, and no coordinates. No foreign key, for the same reason as the rule's
-- site_id: a removed site must not take the punches made there with it.
alter table attendance_time_event add column work_site_id uuid;
alter table attendance_time_event
  add constraint attendance_time_event_work_site_check
    check (work_site_id is null or (latitude is null and longitude is null));

comment on column attendance_time_event.work_site_id is
  'The work site whose area this own punch was checked inside (ADR-0084). Set only with no coordinates: a checked punch keeps the site, not the position.';
