-- Leave taken ahead (owner ask, 7 Dec 2026): an HR officer opens part of next year's leave for one
-- person and one leave type, with a note saying why. Without an open row, a leave type whose days
-- come from a balance refuses a request bigger than what is left.
--
-- The row is a floor below zero, not a credit: nothing is written to the ledger, so the balance
-- shows the deficit honestly and next year's grant pays it back. One open row per person and type;
-- opening again closes the old row and adds a new one, and a closed row stays (soft-deleted) as the
-- record of who opened what and when. Under the standard tenant policy like every tenant table
-- (ADR-0030).

create table leave_advance (
  id               uuid primary key default app_uuid_v7(),
  tenant_id        uuid not null,
  employment_id    uuid not null,
  leave_type_id    uuid not null,
  allowed_minutes  integer not null,
  note             varchar(512) not null,
  -- Security review L-4: an allowance ends by itself after 31 December of the year it was opened.
  ends_on          date not null,
  created_at       timestamptz(6) not null,
  created_by       varchar(255) not null,
  updated_at       timestamptz(6) not null,
  updated_by       varchar(255) not null,
  deleted_at       timestamptz(6),
  deleted_by       varchar(255),
  version          integer not null,
  constraint leave_advance_employment_fk foreign key (employment_id) references employment (id),
  constraint leave_advance_type_fk foreign key (leave_type_id) references leave_type (id),
  constraint leave_advance_minutes_check check (allowed_minutes between 1 and 527040),
  constraint leave_advance_note_check check (length(trim(note)) > 0)
);

create unique index leave_advance_open_key on leave_advance (tenant_id, employment_id, leave_type_id)
  where deleted_at is null;

call app_protect_table('leave_advance');

comment on table leave_advance is
  'Days of a leave type HR opened ahead for one person: how far below zero their balance may go.';
