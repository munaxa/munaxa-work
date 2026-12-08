-- A payroll journal an accountant can post as it is (owner pick, 8 Dec 2026).
--
-- Until now a finalized run booked three things: gross pay to an expense account, every deduction
-- together to one liability account, and net pay to a payable account. The employer's own Social
-- Security share was worked out but never booked, and income tax and Social Security, which are paid
-- to different authorities on different deadlines, were lumped into one liability.
--
-- Three optional account codes on the pay group let a company name the accounts for the employer's
-- Social Security cost, the Social Security payable and the income tax payable. Where a group leaves
-- them empty, the run falls back to the group's expense and deduction accounts, so existing groups
-- keep working and now also book the employer cost.
--
-- Each accounting line also records what it is for (gross pay, employer Social Security, net pay and
-- so on), so the journal download can label a line even when two purposes share an account code.
-- Lines written before this migration have no purpose recorded and are shown as they were.

alter table payroll_group
  add column employer_cost_account varchar(64),
  add column social_security_payable_account varchar(64),
  add column tax_payable_account varchar(64);

alter table payroll_accounting_line
  add column line_purpose varchar(32);
