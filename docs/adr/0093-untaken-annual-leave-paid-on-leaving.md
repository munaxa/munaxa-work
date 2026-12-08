# ADR-0093 — Untaken annual leave is paid by payroll when the job ends

**Status** Accepted by implementation (owner instruction of 8 Dec 2026)
**Date** 2026-12-08
**Author** Munaxa Work engineering
**Approval** Owner, 8 Dec 2026: build every accountant and legal item of the payroll gap audit
(munaxa-platform#382). Independent security review before merge.

## Context

Labour Law No. 8 of 1996, Article 63: when a worker's service ends, the worker is paid for the annual
leave days not taken. Article 61 gives annual leave with full pay. Until now Work stopped paying on
the end date and the untaken days were left for HR to add by hand.

## Decision

1. **Leave states the days, the pack prices them, Payroll adds the line**, the same split as
   ADR-0092. Payroll names the people whose job ends inside the period (`leavers`, from the
   employment it already reads); Leave answers `unusedOnLeaving` with the end date, minutes and days
   for them only. Leave publishes no amount.
2. **Which leave counts.** A leave type whose rule gives yearly days by years of service (annual
   leave as the HR manager set it up) or that HR marked as payable in cash. Sick leave and other
   types are never paid out.
3. **How many days.** The balance of each open leave year that contains the end date, less the part
   of the year's days not earned yet on that day (days are earned a twelfth a month, owner rule of
   7 Dec 2026). Days carried from last year are in the balance and are paid.
4. **Price.** Full fixed monthly pay for work ÷ 30 per day, worked out from minutes (480 a day) and
   rounded once to the fils. The pay group's overtime choice does not change it: Article 61 says
   full pay. Line `jo-leave-payout`, treatment `jo.leave_encashment` (taxed, outside the Social
   Security wage), rule `JO-LL-063`, with the days and daily wage in its sentence (EN/AR).
5. **Reconciliation stays honest.** The leaver's figure is part of Leave's digest, and both snapshot
   capture and reconciliation pass the same leavers, so a later change to the balance shows as stale.
   Periods with no leaver digest exactly as before.

## Consequences

- The last payslip of a leaver carries the payout on its own line; accountants see it in the
  journal and the tax lists like any other taxed earning.
- If HR records leave after the run that changes the balance, reconciliation flags the run.

## Alternatives considered

- **HR adds the amount by hand** (status quo): no legal price, easy to forget. Rejected by the
  owner's instruction to build the item.
- **Price on basic pay only**: Article 61 says full pay, so rejected.

## Sources

Labour Law No. 8 of 1996, Articles 61 and 63 (rule `JO-LL-063` in the Jordan pack).
