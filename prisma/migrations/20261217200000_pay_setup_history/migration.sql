-- Review follow-ups to the owner's 17 Dec 2026 fixes, both approved by the owner the same evening.
--
-- 1. Changes to pay setup are kept (review L-1). Changing a pay item's name, its tax and Social
--    Security treatment or whether it is prorated, or a pay plan's name, writes one row here with
--    the values before and after, who changed it and when. Rows are only ever added.
--
-- 2. A removed "checked" tick on a pay run is kept (review L-2): taking a tick off marks its row
--    removed (deleted_at, deleted_by) instead of deleting it, so only one live tick per result is
--    unique now.

create table compensation_setup_change (
  id              uuid primary key default app_uuid_v7(),
  tenant_id       uuid not null,
  subject_kind    varchar(16) not null,
  subject_id      uuid not null,
  previous_state  jsonb not null,
  new_state       jsonb not null,
  changed_by      varchar(255) not null,
  changed_at      timestamptz(6) not null,
  created_at      timestamptz(6) not null,
  created_by      varchar(255) not null,
  updated_at      timestamptz(6) not null,
  updated_by      varchar(255) not null,
  deleted_at      timestamptz(6),
  deleted_by      varchar(255),
  version         integer not null,
  constraint compensation_setup_change_subject_check
    check (subject_kind in ('component', 'plan'))
);

create index compensation_setup_change_recent_idx
  on compensation_setup_change (tenant_id, changed_at);
create index compensation_setup_change_subject_idx
  on compensation_setup_change (tenant_id, subject_kind, subject_id);

call app_protect_table('compensation_setup_change');

comment on table compensation_setup_change is
  'Each change to a pay item or pay plan definition: before and after, by whom and when. Append only.';

drop index payroll_result_check_result_key;
create unique index payroll_result_check_result_key
  on payroll_result_check (tenant_id, payroll_result_id)
  where deleted_at is null;
