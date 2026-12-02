-- Overtime claims and reimbursement requests (owner ask, 2 Dec 2026; ADR-0087). An employee asks,
-- the steps the claim's type names decide in order (direct manager, then HR officer by default), as
-- leave is decided (ADR-0085). Approval only: nothing here is paid by payroll (owner decision).
--
-- Under the standard tenant policy like every Leave table (ADR-0030).

create table leave_claim_type (
  id                  uuid primary key default app_uuid_v7(),
  tenant_id           uuid not null,
  kind                varchar(16) not null,
  code                varchar(64) not null,
  name_en             varchar(120) not null,
  name_ar             varchar(120) not null,
  approval_steps      text[] not null,
  attachment_required boolean not null,
  currency            char(3),
  active              boolean not null,
  created_at          timestamptz(6) not null,
  created_by          varchar(255) not null,
  updated_at          timestamptz(6) not null,
  updated_by          varchar(255) not null,
  deleted_at          timestamptz(6),
  deleted_by          varchar(255),
  version             integer not null,
  constraint leave_claim_type_kind_check check (kind in ('overtime', 'expense')),
  constraint leave_claim_type_steps_check
    check (cardinality(approval_steps) between 1 and 2
       and approval_steps <@ array['line_manager', 'hr']::text[]),
  constraint leave_claim_type_currency_check
    check ((kind = 'expense') = (currency is not null))
);

create unique index leave_claim_type_code_key on leave_claim_type (tenant_id, code)
  where deleted_at is null;

call app_protect_table('leave_claim_type');

create table leave_claim (
  id              uuid primary key default app_uuid_v7(),
  tenant_id       uuid not null,
  employment_id   uuid not null,
  claim_type_id   uuid not null,
  kind            varchar(16) not null,
  work_date       date not null,
  start_minute    smallint,
  end_minute      smallint,
  amount          numeric(12, 3),
  currency        char(3),
  project         varchar(120),
  note            varchar(1024),
  approval_steps  text[] not null,
  state           varchar(24) not null,
  requested_by    varchar(255) not null,
  requested_at    timestamptz(6) not null,
  created_at      timestamptz(6) not null,
  created_by      varchar(255) not null,
  updated_at      timestamptz(6) not null,
  updated_by      varchar(255) not null,
  deleted_at      timestamptz(6),
  deleted_by      varchar(255),
  version         integer not null,
  constraint leave_claim_type_fk foreign key (claim_type_id) references leave_claim_type (id),
  constraint leave_claim_kind_check check (kind in ('overtime', 'expense')),
  constraint leave_claim_state_check
    check (state in ('pending_approval', 'approved', 'rejected', 'withdrawn')),
  constraint leave_claim_overtime_check
    check (kind <> 'overtime' or (start_minute >= 0 and end_minute <= 1439
       and end_minute > start_minute and amount is null)),
  constraint leave_claim_expense_check
    check (kind <> 'expense' or (amount > 0 and currency is not null and start_minute is null))
);

create index leave_claim_employment_idx on leave_claim (tenant_id, employment_id, work_date desc)
  where deleted_at is null;

call app_protect_table('leave_claim');

create table leave_claim_decision (
  id            uuid primary key default app_uuid_v7(),
  tenant_id     uuid not null,
  claim_id      uuid not null,
  sequence      smallint not null,
  step          varchar(24) not null,
  decision      varchar(16) not null,
  decided_by    varchar(255) not null,
  -- Copied from the claim, so nobody's decision on their own claim can be stored (ADR-0085).
  requested_by  varchar(255) not null,
  comment       varchar(1024),
  decided_at    timestamptz(6) not null,
  created_at    timestamptz(6) not null,
  created_by    varchar(255) not null,
  updated_at    timestamptz(6) not null,
  updated_by    varchar(255) not null,
  deleted_at    timestamptz(6),
  deleted_by    varchar(255),
  version       integer not null,
  constraint leave_claim_decision_claim_fk foreign key (claim_id) references leave_claim (id),
  constraint leave_claim_decision_kind_check check (decision in ('approved', 'rejected')),
  constraint leave_claim_decision_step_check check (step in ('line_manager', 'hr')),
  constraint leave_claim_decision_self_check check (decided_by <> requested_by)
);

create unique index leave_claim_decision_sequence_key
  on leave_claim_decision (tenant_id, claim_id, sequence) where deleted_at is null;

call app_protect_table('leave_claim_decision');

-- A document may be taken by a claim instead of a leave request, never by both.
alter table leave_request_attachment add column leave_claim_id uuid;
alter table leave_request_attachment
  add constraint leave_request_attachment_claim_fk
    foreign key (leave_claim_id) references leave_claim (id);
alter table leave_request_attachment
  add constraint leave_request_attachment_one_owner_check
    check (leave_request_id is null or leave_claim_id is null);
create index leave_request_attachment_claim_idx
  on leave_request_attachment (tenant_id, leave_claim_id) where deleted_at is null;

comment on table leave_claim is
  'Overtime claims and reimbursement requests (ADR-0087). Approval only: payroll does not read this table.';
