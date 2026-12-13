-- Each approval flow's step time limit (owner, 13 Dec 2026: Approval workflows edits each flow's
-- time limit). One limit per leave type or claim type, in whole hours, applying to each of its
-- steps. A target shown in Approvals as "past time limit", never a deadline: nothing reads it to
-- move a request. Removing a limit soft-deletes its row, which stays as the record of who set it.
--
-- Under the standard tenant policy like every Leave table (ADR-0030).

create table leave_step_time_limit (
  id            uuid primary key default app_uuid_v7(),
  tenant_id     uuid not null,
  subject_kind  varchar(16) not null,
  subject_id    uuid not null,
  hours         integer not null,
  created_at    timestamptz(6) not null,
  created_by    varchar(255) not null,
  updated_at    timestamptz(6) not null,
  updated_by    varchar(255) not null,
  deleted_at    timestamptz(6),
  deleted_by    varchar(255),
  version       integer not null,
  constraint leave_step_time_limit_kind_check check (subject_kind in ('leave_type', 'claim_type')),
  constraint leave_step_time_limit_hours_check check (hours between 1 and 8760)
);

create unique index leave_step_time_limit_subject_key
  on leave_step_time_limit (tenant_id, subject_kind, subject_id)
  where deleted_at is null;

call app_protect_table('leave_step_time_limit');

comment on table leave_step_time_limit is
  'How long each approval step of a leave type or claim type should take; shown, never enforced.';
