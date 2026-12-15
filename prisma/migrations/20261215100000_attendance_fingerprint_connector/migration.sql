-- Fingerprint devices (owner approved the Munaxa Attendance Connector design, 15 Dec 2026). A small
-- program on the customer's computer reads new punches from their fingerprint software's database
-- and sends them to Work. Four tables, all under the standard tenant policy (ADR-0030):
--
--   * `attendance_connector_key` is one connection key per site, made by an admin in Attendance >
--     Fingerprint devices. Only a SHA-256 digest of the secret is kept, and its last four
--     characters to recognise it by; the key itself is shown once. The tenant is written inside the
--     key, so the request is put in that company's context *before* the key is looked up, under the
--     tenant policy like any read: no cross-company function is needed. A wrong secret, a revoked
--     key or a key from another company all find nothing. `last_seen_*` is the connector's own
--     report (version and counts only), for the status column.
--   * `attendance_device_number` is a person's number on the fingerprint device when it is not the
--     employee number (owner, 15 Dec 2026: one number per employee; the device may hold it as it is,
--     A-222 or 222, or as its digits: EMP-2023-000004 is 2023000004 on the device). Only companies that turned on "own device numbers" write here.
--   * `attendance_device_setting` holds that one switch per company.
--   * `attendance_device_unmatched` lists the device numbers that matched nobody, per key, so HR can
--     fix them. Numbers, the name on the device and counts only: the punches themselves wait on the
--     customer's computer and are sent again once the number matches.

create table attendance_connector_key (
  id                 uuid primary key default app_uuid_v7(),
  tenant_id          uuid not null,
  name               varchar(120) not null,
  -- No foreign key: a label for the site, checked in this tenant by the handler when given.
  work_site_id       uuid,
  secret_digest      varchar(64) not null,
  key_hint           varchar(8) not null,
  revoked_at         timestamptz(6),
  revoked_by         varchar(255),
  last_seen_at       timestamptz(6),
  last_seen_version  varchar(32),
  last_seen_summary  jsonb not null default '{}',
  created_at         timestamptz(6) not null,
  created_by         varchar(255) not null,
  updated_at         timestamptz(6) not null,
  updated_by         varchar(255) not null,
  deleted_at         timestamptz(6),
  deleted_by         varchar(255),
  version            integer not null,
  constraint attendance_connector_key_digest_check check (secret_digest ~ '^[0-9a-f]{64}$')
);

create index attendance_connector_key_tenant_idx
  on attendance_connector_key (tenant_id, created_at)
  where deleted_at is null;

call app_protect_table('attendance_connector_key');

comment on table attendance_connector_key is
  'Connection keys for the fingerprint connector, one per site. A digest of the secret, never the key.';

create table attendance_device_number (
  id             uuid primary key default app_uuid_v7(),
  tenant_id      uuid not null,
  employment_id  uuid not null,
  device_number  varchar(32) not null,
  created_at     timestamptz(6) not null,
  created_by     varchar(255) not null,
  updated_at     timestamptz(6) not null,
  updated_by     varchar(255) not null,
  deleted_at     timestamptz(6),
  deleted_by     varchar(255),
  version        integer not null,
  constraint attendance_device_number_format_check
    check (device_number ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,31}$')
);

create unique index attendance_device_number_employment_key
  on attendance_device_number (tenant_id, employment_id)
  where deleted_at is null;

-- Letter case does not make a different number (a1 and A1 are one person's number).
create unique index attendance_device_number_number_key
  on attendance_device_number (tenant_id, upper(device_number))
  where deleted_at is null;

call app_protect_table('attendance_device_number');

comment on table attendance_device_number is
  'A person''s own number on the fingerprint device, when it is not the employee number''s digits.';

create table attendance_device_setting (
  id           uuid primary key default app_uuid_v7(),
  tenant_id    uuid not null,
  own_numbers  boolean not null,
  created_at   timestamptz(6) not null,
  created_by   varchar(255) not null,
  updated_at   timestamptz(6) not null,
  updated_by   varchar(255) not null,
  deleted_at   timestamptz(6),
  deleted_by   varchar(255),
  version      integer not null
);

create unique index attendance_device_setting_tenant_key
  on attendance_device_setting (tenant_id);

call app_protect_table('attendance_device_setting');

comment on table attendance_device_setting is
  'Whether this company''s devices use their own numbers instead of the employee number''s digits.';

create table attendance_device_unmatched (
  id                 uuid primary key default app_uuid_v7(),
  tenant_id          uuid not null,
  connector_key_id   uuid not null,
  device_number      varchar(32) not null,
  name_on_device     varchar(120),
  first_seen_at      timestamptz(6) not null,
  last_seen_at       timestamptz(6) not null,
  punches            integer not null,
  created_at         timestamptz(6) not null,
  created_by         varchar(255) not null,
  updated_at         timestamptz(6) not null,
  updated_by         varchar(255) not null,
  deleted_at         timestamptz(6),
  deleted_by         varchar(255),
  version            integer not null,
  constraint attendance_device_unmatched_format_check
    check (device_number ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,31}$'),
  constraint attendance_device_unmatched_punches_check check (punches >= 0)
);

create unique index attendance_device_unmatched_number_key
  on attendance_device_unmatched (tenant_id, connector_key_id, device_number);

call app_protect_table('attendance_device_unmatched');

comment on table attendance_device_unmatched is
  'Device numbers that matched no employee, per connection key. Numbers and counts only.';

-- Matching a device number to an employee number (owner, 15 Dec 2026: numbers are sent as they
-- are in the table, letters included): the same number, letter case ignored, first; else the
-- same digits, leading zeros ignored. Both without a scan of every employment.
create index employment_number_upper_idx
  on employment (tenant_id, (upper(employment_number)))
  where deleted_at is null;
create index employment_number_digits_idx
  on employment (tenant_id, (ltrim(regexp_replace(employment_number, '[^0-9]', '', 'g'), '0')))
  where deleted_at is null;
