-- "Checked" ticks on a pay run's employees (owner, 17 Dec 2026): HR marks each person whose pay it
-- has looked at, so the next reviewer knows who is done. One row per result while it is ticked;
-- removing the tick deletes the row. It records who ticked and when, and changes no money.

create table payroll_result_check (
  id                 uuid primary key default app_uuid_v7(),
  tenant_id          uuid not null,
  payroll_run_id     uuid not null,
  payroll_result_id  uuid not null,
  checked_by         varchar(255) not null,
  checked_at         timestamptz(6) not null,
  created_at         timestamptz(6) not null,
  created_by         varchar(255) not null,
  updated_at         timestamptz(6) not null,
  updated_by         varchar(255) not null,
  deleted_at         timestamptz(6),
  deleted_by         varchar(255),
  version            integer not null
);

create unique index payroll_result_check_result_key
  on payroll_result_check (tenant_id, payroll_result_id);
create index payroll_result_check_run_idx
  on payroll_result_check (tenant_id, payroll_run_id);

call app_protect_table('payroll_result_check');

comment on table payroll_result_check is
  'Which pay run results HR has marked as checked, by whom and when. No pay figures.';
