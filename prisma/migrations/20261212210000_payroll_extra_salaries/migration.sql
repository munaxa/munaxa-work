-- Extra monthly salaries a pay group pays a year (owner, 12 Dec 2026; ADR-0100): 1 for a 13th
-- salary, 2 for a 13th and a 14th. The Jordan pack adds them, spread over twelve months, to a Social
-- Security wage it works out from the basic salary, as the company's accountant does. 0 is none,
-- which every existing group keeps.
alter table payroll_group
  add column extra_salaries_per_year smallint not null default 0;

alter table payroll_group
  add constraint payroll_group_extra_salaries_range
  check (extra_salaries_per_year between 0 and 12);
