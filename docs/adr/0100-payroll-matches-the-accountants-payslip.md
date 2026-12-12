# ADR-0100 — Payroll matches the accountant's payslip: yearly-bracket tax, an allowance outside SSC, and a provident fund

**Status** Accepted by implementation
**Date** 2026-12-12
**Author** Munaxa Work engineering
**Approval** Owner, 12 Dec 2026: "Make them identical, for the provident fund make like an admin can
add it with a percentage from employee and company", then "PR, merge when checks pass"

## Context

The owner compared Work with a real Jordanian payslip from an accountant he trusts: basic 1,871 +
site allowance 200 = 2,071; Social Security 152.019, tax 36.267, provident fund 37.420, other
deductions 14.813; net 1,830.481 JOD (family exemption 18,000). Work gave 1,827.142. Three things
differed:

1. **Tax.** Work used the ISTD monthly withholding table (416-dinar bands, ADR of 29 Nov 2026) and got
   36.300. The accountant applies the Income Tax Law Art. 11 yearly brackets to the yearly taxable
   income and divides by twelve: (2,071 × 12 − 18,000 = 6,852 → 5,000 × 5% + 1,852 × 10% = 435.2) /
   12 = 36.267. The monthly table is a rounded twelfth of the same brackets, so the year's tax is the
   same either way within a few fils; the yearly method is what the accountant (and the ISTD yearly
   return) produces.
2. **Social Security.** The slip's 152.019 is 7.5% of 2,026.917 = basic × 13/12 with the site
   allowance left out. The 13/12 most likely reflects a thirteenth salary in the reported wage; it is
   the accountant's to confirm. Work already lets HR record the year's reported SSC wage on the
   statutory profile (ADR-0098); recording 2,026.917 gives 152.019.
3. **Provident fund.** 2% of basic, kept by the employer. Work had no such deduction (configured
   deductions are fixed or a percentage of gross).

## Decision

- **Tax from the yearly brackets.** `monthlyWithholding` computes yearly taxable = (monthly taxable ×
  12 − exemptions), kept to the fils (the accountant's third slip, with 4,187.349 other income, gives
  981.254 only without rounding down to the dinar); yearly tax from `JO-IT-001`; monthly = yearly / 12 rounded
  half-up to the fils. The national contribution likewise from its yearly threshold (`JO-NC-001`) /
  12. The monthly rules `JO-IT-002` and `JO-NC-002` stay in the pack as reference and are no longer
  applied. Pack version `2026.12.12-1`.
- **An allowance taxed but outside Social Security.** New Jordan class `jo.site_allowance`: taxable,
  excluded from the SSC wage. Admin "Add an allowance" (Compensation) defines a fixed monthly
  allowance as `jo.fixed_allowance` (taxed, in SSC) or `jo.site_allowance`; the salary form then
  picks the basic or an allowance.
- **Provident fund.** Payroll owns it (no new module): `payroll_provident_fund` (versioned terms:
  employee and company basis points, base `basic` or `fixed_pay`, effective from) and
  `payroll_provident_member` (versioned membership per job: joined, left), both append-only with the
  immutability trigger and row-level security. The run's snapshot records the terms and membership
  in force (`provident_facts`). The calculation adds one deduction line `provident-fund` (source
  `benefit`) = employee share of the base (the recurring earnings of components of kind `base`, or
  all recurring earnings for `fixed_pay`), and records the company share in the line's detail. The
  journal debits the company share as `employer_provident_fund` and credits both shares to the
  deduction account as `provident_fund_payable`. The employee share does not reduce taxable income
  (as on the accountant's slip). Commands `payroll.record-provident-fund`,
  `payroll.record-provident-member`, query `payroll.provident-fund`, all behind `payroll.manage`;
  `GET/PUT /payroll/provident-fund`, `PUT /payroll/employments/{id}/provident-fund`. Admin: Pay setup
  shows the terms, the members and "Add an employee to the fund".

- **Extra salaries a year** (owner, 12 Dec 2026: "we pay 13th salary or more"). Pay group setting
  `extra_salaries_per_year` (0 to 12, migration `20261212210000_payroll_extra_salaries`,
  `PATCH /payroll/groups/{id}/extra-salaries`, admin Pay setup "Extra salaries a year"). When HR has
  not recorded the year's SSC wage, the Jordan pack adds basic × extra / 12 to the wage it works out
  (rule `JO-SSC-034`, status unverified: the accountant's practice, two slips, to be confirmed with
  Social Security). A recorded wage still wins.

## Consequences

- With the reported SSC wage recorded and the 14.813 "other deductions" entered as a fixed deduction,
  the accountant's slip is reproduced to the fils (`payroll.accountant-payslip.spec.ts`).
- Worked examples and expected figures moved by a few fils to the yearly method.
- Not modelled: provident fund vesting, interest, or paying the fund out on leaving; the fund's
  balance is the sum of finalized lines. A tax exemption for provident contributions is not applied.
- The 13/12 SSC wage is entered by HR, not derived; confirm the reason with the accountant.
