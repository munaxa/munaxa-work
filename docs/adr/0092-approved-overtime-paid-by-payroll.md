# ADR-0092 — Approved overtime is paid by payroll on its own lines

**Status** Accepted by implementation (owner decision of 8 Dec 2026)
**Date** 2026-12-08
**Author** Munaxa Work engineering
**Supersedes** the "HR adds the money by hand" part of ADR-0087. ADR-0065 still holds: Attendance's
candidate minutes are never paid.
**Approval** Owner, 8 Dec 2026: "Can we pay the approved overtime but in separate line?" Independent
security review before merge.

## Context

Overtime claims (ADR-0087) are asked by the employee and approved by the manager and HR, each for one
day with a start and an end time. Until now an approved claim changed nothing in payroll: HR typed
an amount by hand, and nothing applied the legal rate. Labour Law No. 8 of 1996 Article 59 says an
overtime hour is paid **not less than 125%** of the usual wage, and **not less than 150%** on the
weekly rest day or a religious or official holiday. Article 56 sets eight hours a day. No article
defines an hourly wage; dividing the monthly wage by 30 days and 8 hours is the common practice.
Article 59 says "usual wage" and does not list which pay items that covers.

## Decision

1. **Leave publishes, the pack prices, Payroll adds.** Leave's payroll-period read now carries each
   approved overtime claim worked in the period (minutes and the kind of day). Payroll keeps it in
   the run's snapshot; the Jordan pack prices it and returns earning lines; Payroll adds them like
   any other country-rule line. Nothing in Leave has a rate, and nothing in Payroll knows Jordan.
2. **Two lines, never one.** `jo-overtime-125` for hours on a working day and `jo-overtime-150` for
   hours on a rest day or holiday, each with the hours, the hourly wage and the rate in its own
   sentence on the payslip. Treatment `jo.overtime`: taxed, outside the Social Security wage.
3. **The kind of day** comes from the claim's type when it is one of the usual three ("on a working
   day", "on a rest day", "on a public holiday", which the manager and HR approved) and from the
   working calendar. Either one calling it a rest day or holiday makes it one, so the employee is
   never paid below the law. A day neither can name is paid at 125% (the least the law allows) and
   the payslip asks HR to check it (`overtime_day_not_confirmed`). The pack never guesses from the
   weekday.
4. **Hourly wage** = the monthly wage ÷ 30 ÷ 8, worked out exactly and rounded once to the fils.
   Which pay is the monthly wage is a **pay group setting** (`overtime_base`): every fixed monthly
   item that is pay for work (`fixed_pay`, the default; expense reimbursements are not pay for
   work), or the basic salary alone (`basic`). The rates are the law's minimums; a company that pays
   more still needs a manual adjustment.
5. Expense claims are still paid by hand.

## Consequences

- An approved overtime claim is paid in the month it was worked, without anyone typing an amount.
- Changing a claim after a run was calculated changes Leave's digest, so reconciliation marks the
  run stale. Periods without overtime digest exactly as before, so no earlier run turns stale.
- A claim approved after its month's run was finalized is not paid by that run; it needs a
  correction run, as any late change does.
- Overtime from Attendance's own minutes is still not paid (ADR-0065); only approved claims are.

## Addendum, 8 Dec 2026: claims approved late are paid once (security review L-1)

A claim worked in one month and approved after that month's run was finalized was never paid.
Leave now publishes every approved claim worked in the twelve months before the period and up to
its end. When Payroll captures a run, it leaves out any claim already named on an earning line of a
finalized run that was not reversed, so each claim is paid exactly once, in the first run after its
approval. Such a line carries review warning `overtime_paid_late`: it is priced on the current
month's pay, and HR checks it. A claim approved more than twelve months after the day worked is not
picked up and has to be added by hand.

## Addendum, 8 Dec 2026: rollout and two open runs (security review N-1, N-2)

- **N-1, rollout.** Before this release overtime was paid by hand. Each pay group now has
  `overtime_paid_from`, the day it began paying overtime through payroll. The migration sets it to
  the day it runs for existing groups, and the database sets it to the creation day for new ones.
  The application never writes it. Claims for work before that day are left out of every run, so
  a claim already paid by hand is not paid again. The overtime setting page shows the day.
- **N-2, two open runs.** Two runs calculated before either is finalized could both carry the same
  late claim. Finalizing now takes a transaction lock for the tenant's finalizations and refuses
  with `overtime_already_paid` when a claim on the run's lines is already on a finalized,
  unreversed run. Recalculating the run leaves the claim out.
