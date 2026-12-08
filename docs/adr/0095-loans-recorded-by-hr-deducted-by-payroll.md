# ADR-0095 — Loans and salary advances: HR records them, payroll deducts them

**Status** Accepted by implementation (owner decision of 8 Dec 2026)
**Date** 2026-12-08
**Author** Munaxa Work engineering
**Approval** Owner, 8 Dec 2026, on a decision card: "HR records loans, payroll deducts". No
employee application, no guarantor. Independent security review before merge.

## Context

Phase 10.1 (`work prompts/11A_PHASE_10.1_LOANS_ADVANCES.md`) gives loans their own domain:
`DOMAIN_OWNERSHIP.md` names a `loans` module, and Payroll's `deductions.ts` reserved the
`loan_advance` deduction source with no producer, because recording a balance in Payroll would make
it the owner of a domain it must not own.

**Jordan Labour Law No. 8 of 1996, Article 47(A)** allows a deduction from the wage to recover an
advance the employer gave, provided **each instalment recovered is not more than 10% of the wage**.
Read on 8 Dec 2026 from the law text the Ministry of Interior publishes, and checked against
WageIndicator's Jordan summary. Neither states an exception for the final pay.

## Decision

1. **A `loans` module** (`@work/loans`, table `loan`) holds what HR recorded: employment, loan or
   salary advance, currency and amount, number of monthly instalments (1 to 120), first month, a
   note. The instalment is amount ÷ count rounded up, so the last one is the remainder (AD-003).
   Terms cannot change once recorded (a trigger refuses it); a loan recorded by mistake can be
   cancelled while nothing has been repaid. Permissions: `loans.loan.read`, `loans.loan.manage`
   (both need a second factor) and `loans.loan.read-own`.
2. **No balance is stored** (AD-004, AD-005). A repayment exists only as a `loan_advance` deduction
   line of a finalized, unreversed payroll run, with the loan id as its `source_reference`. Loans
   asks Payroll (`payroll.loan-repayments`, bounded grant) to show what was repaid, what is owed and
   the months still to come.
3. **Payroll pulls terms** (`loans.payroll-terms`, bounded grant) for active loans whose first month
   is on or before the period, works out what is still owed from its own finalized lines, and
   records both in the run's snapshot (`loan_facts`). Each run takes:
   - the instalment, or what is left when less;
   - in the month a job ends, everything left;
   - never more than the country's cap on one instalment (Jordan pack rule `JO-LL-047-A`, 10% of
     the month's gross pay), applied on final pay too while the owner's answer on that is pending;
   - never so much that net pay falls below zero: loan lines are given back first, statutory
     deductions are never reduced for a loan.
   What is not taken stays owed and the next run asks again.
4. **Finalize re-checks** under the tenant's finalize lock (as for overtime, review N-2): if another
   run was finalized for the same loan after this one was captured, finalizing is refused with
   `loan_repayments_changed` and a recalculation reads the new balance.
5. If Loans cannot be asked, the employment is blocked with `loans_unavailable` rather than paid as
   if nothing were owed.

## Consequences

- HR sees, and the employee sees in the portal and app, exactly what payroll took and what remains.
- A loan line does not reduce taxable or Social Security wage: the Jordan pack only treats unpaid
  leave as a pay reduction.
- Loans sit behind the salary-viewer rule (ADR-0088) as well as two-step sign-in. A loan's monthly
  repayments come from payroll results, and when the Art. 47 limit or net pay cuts an instalment
  the amount taken shows the pay (security review M-1, 8 Dec 2026). So HR needs the salary role to
  read or record loans; the employee's own loans (`loans.loan.read-own`) stay visible to them.
- Cancelling a loan and finalizing a run take the same per-tenant lock, and finalize asks Loans
  again for the run's loans: a loan cancelled after the run was calculated stops the finalize
  (`loan_cancelled`) instead of being deducted (security review L-1).

## Alternatives considered

- **A loans area inside Payroll**: refused by `DOMAIN_OWNERSHIP.md` and `deductions.ts`.
- **A stored balance updated on finalize**: two copies of one fact that a reversal would have to
  keep in step; derived is simpler and always right.
- **Employee applications, guarantors, interest**: the specification allows them; the owner chose
  HR-recorded loans only. They can be added later without changing what is stored.
