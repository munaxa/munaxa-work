# ADR-0098 — A month is paid once, review points are acknowledged, and the Jordan SSC wage follows the bylaw

**Status** Accepted by implementation (owner decision of 9 Dec 2026)
**Date** 2026-12-09
**Author** Munaxa Work engineering
**Approval** Owner, 9 Dec 2026, decision card "Which payroll problems should I fix now?": "Top 5 plus
Social Security". It follows the independent payroll audit of the same day (findings 1, 2, 6, 11 and
new findings N-1, N-2, N-4, N-5, N-6). Independent security review before merge.
**Amends** ADR-0066 (a reversal run is written finalized), ADR-0060 (an approval records the review
list it acknowledged).

## Context

The independent audit proved two ways to pay one month twice in the in-memory harness, and found
that the Jordan pack paid non-JOD pay with no deductions, withheld as a resident from anyone with no
profile, showed review codes only on the payslip somebody opened, and took the Social Security wage
in ways the Coverage Bylaw 14/2015 does not (no minimum-wage floor, no pre-1/5/2010 ceiling, a
"January wage" with no year, the car payment itself in the wage).

## Decision

1. **Calculate after finalize is refused** (`period_already_paid`) while a finalized, unreversed
   run stands for the period; finalize re-checks it under the tenant's finalize lock. The way to
   change a paid month is to reverse it, then calculate a `correction` run.
2. **A reversal run is written finalized, with no results.** It records who reversed what and pays
   nothing. It never holds the period's open slot, cannot be calculated, approved, finalized or
   reversed (`run_is_reversal`). A migration closes any reversal left open by the old code.
3. **Jordan blocks instead of guessing.** Pay in a currency other than JOD (`jo_currency_not_supported`)
   and an employee with no recorded profile (`jo_statutory_profile_missing`) become exceptions.
4. **Review before approval.** `GET /payroll/runs/{id}/review` lists, per result, the review codes on
   its lines (codes only, no amounts, behind `payroll.read-result`) with a digest. Approving a run
   that has any requires that digest; a list changed by a recalculation is refused
   (`review_not_acknowledged`). The decision row stores the digest and the count. The admin run page
   shows the list and asks the approver to tick that they checked it. Jordan exceptions show the
   pack's own sentence instead of the raw code.
5. **SSC wage (Coverage Bylaw 14/2015).** The profile records the wage reported to SSC per year
   (Art. 14); a figure is used only for its own year, and an undated figure is ignored and flagged.
   Without one, the wage is derived and flagged for review when pay changed after January (or the
   joining month). The contribution wage is raised to the minimum wage (Art. 14(ج)(1)). A person
   insured before 1/5/2010 is capped at JOD 5,000 (Art. 14(د)(1)), flagged for confirmation; the
   frozen wage above 5,000 (Art. 14(د)(2)) is still refused. A car-use payment counts as the amount
   recorded for it (peers' transport allowance or the amount SSC set, Art. 11(B)); without it the
   employee is held.

## Consequences

- Employees with no Jordan profile are held until HR saves one. The demo and test loaders already
  record profiles.
- An approver now has a box to tick whenever the run has review points.
- Pack version 2026.12.09-1. Migration `20261209200000_payroll_pay_once_review`.

## Alternatives considered

- Negated reversal lines that net the month to zero: more moving parts and still a second payment
  file; a terminal record plus a fresh correction run is simpler and auditable.
- Converting non-JOD pay at a rate: no rate source is owned by this product (ADR-0067).
- Blocking every employee whose SSC wage for the year is not recorded: correct but would stop every
  run until HR records January wages; a review flag when pay changed keeps runs moving and visible.
