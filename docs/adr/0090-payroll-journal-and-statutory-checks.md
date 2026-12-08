# ADR-0090 — The payroll journal books what an accountant posts, and the Jordan pack checks the law it can

**Status** Accepted by implementation (owner request of 8 Dec 2026)
**Date** 2026-12-08
**Author** Munaxa Work engineering
**Approval** Owner, 8 Dec 2026, on the payroll accountant/legal gap list: "Start building them all,
when not sure don't invent but make a deep research and check twice for the information then
apply". Independent security review before merge.

## Context

A finalized run booked gross pay to an expense account, every deduction together to one liability
and net pay to a payable (ADR-0067). The employer's own Social Security share was calculated by the
Jordan pack and shown on the payslip, but never booked, so the company's payroll cost and its
Social Security liability were both understated. Income tax and Social Security, owed to different
bodies on different deadlines, sat in one account. The account codes were placeholders the admin
screen wrote once (`payroll-expense`, `payroll-deductions`, `payroll-payable`) and nothing could
change them.

Two legal facts were also missing from the pack: the 2027 Social Security ceiling, which is not
published yet, and the minimum wage.

## Decision

1. **Journal.** Each result books: debit gross to the expense account and the employer's Social
   Security share to an employer-cost account (both split by cost centre); credit the employee and
   employer Social Security to a Social Security payable, income tax and the national contribution
   to a tax payable, every other deduction to the deduction account, and net pay to the payable.
   Each line records its purpose. The three new accounts are optional and fall back to the expense
   and deduction accounts, so existing groups keep working and now also book the employer cost.
2. **Liability kind.** A statutory line names who it is owed to (`liabilityKind`). Lines written
   before it are read by shape: a statutory line with an employer rate is Social Security.
3. **Account codes are editable** (`PATCH /payroll/groups/:id/accounts`, `payroll.manage`), checked
   for shape only (1 to 64 characters, no control characters): the codes are the company's own.
4. **Journal download.** A run report, *Payroll journal*, writes the lines and the totals per account.
5. **2027 ceiling.** SSC adjusts the ceiling each January by the previous year's inflation and
   announced the 2026 figure on 14 May 2026, so no 2027 figure can be known today. The pack keeps
   January 2027 payroll running on the 2026 figure (JOD 3,733) under a rule marked `provisional`,
   and every line it touches carries a review warning. It is not presented as the 2027 figure.
6. **Minimum wage.** JOD 290 a month, 1 Jan 2025 to 31 Dec 2027 (Ministry of Labour). A wage below
   it is flagged for review, never raised or refused: part-time contracts and groups with their own
   decision may differ.
7. **Review warnings are shown** on the admin payslip ("To check before approving").

## Consequences

- A run finalized after this change has more accounting lines (up to six kinds per result).
  Runs finalized earlier keep the lines they had.
- When SSC publishes the 2027 ceiling, the provisional rule is replaced by the real one and runs for
  people paid above JOD 3,733 are corrected with a correction run.

## Alternatives considered

- **Block 2027 payroll until the ceiling is published** (what the pack did): stops every company's
  January payroll for months over a figure that affects only people paid above JOD 3,733.
- **Estimate the 2027 ceiling from a forecast inflation rate**: invents a legal figure.
- **Hard-code Jordan's deduction codes in the payroll module**: the module owns no country (ADR-0067).
