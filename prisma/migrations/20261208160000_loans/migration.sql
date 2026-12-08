-- Loans and salary advances (owner, 8 Dec 2026: "HR records loans, payroll deducts").
--
-- Loans owns the loan as HR recorded it: who, how much, in how many monthly instalments, from which
-- month. It holds no balance: what was repaid is the loan lines of finalized payroll runs, and the
-- balance is derived from them (AD-004, AD-005 of the Phase 10.1 specification). The terms never
-- change once recorded; a loan recorded by mistake is cancelled while nothing has been repaid.

create table loan (
  id                 uuid primary key default app_uuid_v7(),
  tenant_id          uuid not null,
  employment_id      uuid not null,
  kind               varchar(16) not null,
  currency_code      char(3) not null,
  currency_exponent  smallint not null,
  amount_minor       bigint not null,
  instalment_count   smallint not null,
  instalment_minor   bigint not null,
  first_period       date not null,
  note               varchar(300),
  state              varchar(16) not null default 'active',
  cancelled_at       timestamptz(6),
  cancelled_by       varchar(255),
  cancel_reason      varchar(300),
  created_at         timestamptz(6) not null,
  created_by         varchar(255) not null,
  updated_at         timestamptz(6) not null,
  updated_by         varchar(255) not null,
  deleted_at         timestamptz(6),
  deleted_by         varchar(255),
  version            integer not null,
  constraint loan_kind_check check (kind in ('loan', 'advance')),
  constraint loan_currency_check check (currency_code ~ '^[A-Z]{3}$'),
  constraint loan_exponent_check check (currency_exponent between 0 and 4),
  constraint loan_amount_check check (amount_minor > 0),
  constraint loan_instalment_count_check check (instalment_count between 1 and 120),
  constraint loan_instalment_check
    check (instalment_minor > 0 and instalment_minor <= amount_minor),
  constraint loan_first_period_check check (extract(day from first_period) = 1),
  constraint loan_state_check check (state in ('active', 'cancelled')),
  constraint loan_cancelled_check
    check ((state = 'cancelled') = (cancelled_at is not null and cancelled_by is not null))
);

create index loan_employment_idx on loan (tenant_id, employment_id) where deleted_at is null;
create index loan_active_idx on loan (tenant_id, first_period) where state = 'active' and deleted_at is null;

call app_protect_table('loan');

-- The terms as recorded are what payroll deducted against: they cannot be edited afterwards.
create or replace function app_loan_terms_immutable() returns trigger
  language plpgsql
as $$
begin
  if new.employment_id <> old.employment_id or new.kind <> old.kind
     or new.currency_code <> old.currency_code or new.currency_exponent <> old.currency_exponent
     or new.amount_minor <> old.amount_minor or new.instalment_count <> old.instalment_count
     or new.instalment_minor <> old.instalment_minor or new.first_period <> old.first_period then
    raise exception 'loan terms cannot change once recorded' using errcode = 'check_violation';
  end if;
  if old.state = 'cancelled' and new.state <> 'cancelled' then
    raise exception 'a cancelled loan stays cancelled' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger loan_terms_immutable before update on loan
  for each row execute function app_loan_terms_immutable();

comment on table loan is
  'Loans and salary advances HR recorded. Terms only; repayments are payroll deduction lines.';

-- Payroll records which loans a run took instalments for, and what was owed at the time.
alter table payroll_input_snapshot add column loan_facts jsonb;
