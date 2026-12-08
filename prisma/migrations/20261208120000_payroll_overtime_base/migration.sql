-- Approved overtime is paid by payroll on its own lines (owner, 8 Dec 2026).
--
-- Labour Law Article 59 prices an overtime hour from the worker's "usual wage" and does not say which
-- pay items that covers. Each pay group says which: every fixed monthly item that is pay for work
-- ('fixed_pay', the default when nothing is set) or the basic salary alone ('basic'). The hourly wage
-- is that monthly figure divided by 30 days and 8 hours.

alter table payroll_group
  add column overtime_base varchar(16);

alter table payroll_group
  add constraint payroll_group_overtime_base_known
  check (overtime_base is null or overtime_base in ('fixed_pay', 'basic'));

-- The day each pay group began paying overtime through payroll (review N-1). Claims for work done
-- before it were settled by hand before this release and stay outside payroll, so a rollout never
-- pays them a second time. Existing groups take the day this migration runs; a new group the day
-- it is created. Nothing in the application writes it.
alter table payroll_group
  add column overtime_paid_from date not null default current_date;
