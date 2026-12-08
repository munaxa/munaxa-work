-- Announcements (owner, 8 Dec 2026): HR writes a title and a message in English and Arabic, for
-- everyone, some departments or some work sites, and sends it now or at a set time. The app shows
-- it on Home until opened and the phones are told.
--
-- The owner chose NO read count: HR never sees who read an announcement. announcement_read exists
-- only so each reader's own list loses its dot; no HR screen or query reads it (ADR-0097).

create table announcement (
  id             uuid primary key default app_uuid_v7(),
  tenant_id      uuid not null,
  title          jsonb not null,
  body           jsonb not null,
  audience_kind  varchar(16) not null,
  audience_ids   uuid[] not null default '{}',
  state          varchar(16) not null,
  publish_at     timestamptz(6),
  created_at     timestamptz(6) not null,
  created_by     varchar(255) not null,
  updated_at     timestamptz(6) not null,
  updated_by     varchar(255) not null,
  deleted_at     timestamptz(6),
  deleted_by     varchar(255),
  version        integer not null,
  constraint announcement_audience_kind_check
    check (audience_kind in ('everyone', 'units', 'sites')),
  constraint announcement_audience_ids_check
    check ((audience_kind = 'everyone') = (cardinality(audience_ids) = 0)
           and cardinality(audience_ids) <= 50),
  constraint announcement_state_check
    check (state in ('draft', 'scheduled', 'sent', 'withdrawn')),
  constraint announcement_publish_at_check
    check (state not in ('scheduled', 'sent') or publish_at is not null),
  constraint announcement_title_check check (jsonb_typeof(title) = 'object'),
  constraint announcement_body_check check (jsonb_typeof(body) = 'object')
);

create index announcement_list_idx on announcement (tenant_id, created_at desc)
  where deleted_at is null;
create index announcement_due_idx on announcement (tenant_id, publish_at)
  where state = 'scheduled' and deleted_at is null;
create index announcement_sent_idx on announcement (tenant_id, publish_at desc)
  where state = 'sent' and deleted_at is null;

call app_protect_table('announcement');

comment on table announcement is
  'Company announcements HR writes. Title and message per language, audience, state, send time.';

create table announcement_read (
  id               uuid primary key default app_uuid_v7(),
  tenant_id        uuid not null,
  announcement_id  uuid not null,
  membership_id    uuid not null,
  read_at          timestamptz(6) not null,
  created_at       timestamptz(6) not null,
  created_by       varchar(255) not null,
  updated_at       timestamptz(6) not null,
  updated_by       varchar(255) not null,
  deleted_at       timestamptz(6),
  deleted_by       varchar(255),
  version          integer not null,
  constraint announcement_read_announcement_fk
    foreign key (announcement_id) references announcement (id)
);

create unique index announcement_read_member_key
  on announcement_read (tenant_id, announcement_id, membership_id);
create index announcement_read_membership_idx on announcement_read (tenant_id, membership_id);

call app_protect_table('announcement_read');

comment on table announcement_read is
  'A reader''s own "opened" mark, only to take the dot off their list. Never shown to HR.';
