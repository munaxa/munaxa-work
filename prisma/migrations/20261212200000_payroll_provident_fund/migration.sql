-- The company provident fund (ADR-0100; owner, 12 Dec 2026: "an admin can add it with a percentage
-- from employee and company"). Payroll keeps the fund's terms (the employee's and the company's
-- percentage and what they are taken from) and who is in it, from which date. Both tables are
-- append-only: every change is a new version, so the terms a past payslip used stay on record.
--
-- A run copies the terms and the membership into its input snapshot (`provident_facts`), so a
-- later change never alters a calculated or paid payslip.

create table payroll_provident_fund (
  id                    uuid primary key default app_uuid_v7(),
  tenant_id             uuid           not null,
  fund_version          integer        not null,
  employee_basis_points integer        not null,
  employer_basis_points integer        not null,
  base                  varchar(16)    not null,
  effective_from        date           not null,
  recorded_at           timestamptz(6) not null,
  recorded_by           varchar(255)   not null,
  created_at            timestamptz(6) not null,
  created_by            varchar(255)   not null,
  updated_at            timestamptz(6) not null,
  updated_by            varchar(255)   not null,
  -- Present because every table carries them. Unusable here: the trigger refuses every update.
  deleted_at            timestamptz(6),
  deleted_by            varchar(255),
  version               integer        not null,

  constraint payroll_provident_fund_version_positive check (fund_version > 0),
  constraint payroll_provident_fund_employee_rate check (employee_basis_points between 0 and 10000),
  constraint payroll_provident_fund_employer_rate check (employer_basis_points between 0 and 10000),
  constraint payroll_provident_fund_base check (base in ('basic', 'fixed_pay')),
  constraint payroll_provident_fund_recorder_present check (btrim(recorded_by) <> '')
);

create unique index payroll_provident_fund_version_idx
  on payroll_provident_fund (tenant_id, fund_version);

create table payroll_provident_member (
  id             uuid primary key default app_uuid_v7(),
  tenant_id      uuid           not null,
  employment_id  uuid           not null,
  member_version integer        not null,
  joined_on      date           not null,
  left_on        date,
  recorded_at    timestamptz(6) not null,
  recorded_by    varchar(255)   not null,
  created_at     timestamptz(6) not null,
  created_by     varchar(255)   not null,
  updated_at     timestamptz(6) not null,
  updated_by     varchar(255)   not null,
  deleted_at     timestamptz(6),
  deleted_by     varchar(255),
  version        integer        not null,

  constraint payroll_provident_member_version_positive check (member_version > 0),
  constraint payroll_provident_member_dates check (left_on is null or left_on >= joined_on),
  constraint payroll_provident_member_recorder_present check (btrim(recorded_by) <> '')
);

create unique index payroll_provident_member_version_idx
  on payroll_provident_member (tenant_id, employment_id, member_version);

create or replace function app_payroll_provident_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'payroll_provident_immutable'
    using errcode = 'restrict_violation',
          detail = format('%s %s is immutable', tg_table_name, old.id),
          hint = 'Record a new version instead.';
end; $$;

create trigger payroll_provident_fund_no_mutation
  before update or delete on payroll_provident_fund
  for each row execute function app_payroll_provident_immutable();

create trigger payroll_provident_member_no_mutation
  before update or delete on payroll_provident_member
  for each row execute function app_payroll_provident_immutable();

call app_protect_table('payroll_provident_fund');
call app_protect_table('payroll_provident_member');

comment on table payroll_provident_fund is
  'The company provident fund''s terms (employee and company percentage, base); one row per version.';
comment on table payroll_provident_member is
  'Who is in the company provident fund, from and to which date; one row per version, never changed.';

-- What a run consumed: the fund's terms and the membership, or null when not in the fund.
alter table payroll_input_snapshot add column provident_facts jsonb;
