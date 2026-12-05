-- The phones that receive Munaxa Work push notifications (owner request, 5 Dec 2026; ADR-0089).
-- One row per phone and member: the Munaxa Work app registers its Firebase Cloud Messaging token
-- after sign-in and removes it on sign-out. The token addresses a phone, not a person, so it is
-- kept per membership (this person in this company) and a token moved to another member of the
-- same company is taken over by the newest registration. A token Firebase reports as no longer
-- registered is deleted by the sender.
--
-- A forgotten phone is deleted outright rather than soft-deleted: a token is a delivery address
-- for one installation, not a business record, and keeping it would only keep it usable.
-- The audit and version columns follow the standard every tenant table has.
--
-- Nothing about a request is stored here, and a notification carries no name, date or reason.
-- Under the standard tenant policy like every tenant table (ADR-0030).

create table push_device (
  id             uuid primary key default app_uuid_v7(),
  tenant_id      uuid not null,
  membership_id  uuid not null,
  token          varchar(4096) not null,
  platform       varchar(16) not null,
  language       varchar(16),
  created_at     timestamptz(6) not null,
  created_by     varchar(255) not null,
  updated_at     timestamptz(6) not null,
  updated_by     varchar(255) not null,
  deleted_at     timestamptz(6),
  deleted_by     varchar(255),
  version        integer not null,
  constraint push_device_platform_check check (platform in ('android', 'ios')),
  constraint push_device_token_check check (length(token) between 32 and 4096)
);

create unique index push_device_tenant_token_key on push_device (tenant_id, token);
create index push_device_tenant_membership_idx on push_device (tenant_id, membership_id);

call app_protect_table('push_device');

comment on table push_device is
  'Phones registered for Munaxa Work push notifications, per member. Holds a delivery token only.';
