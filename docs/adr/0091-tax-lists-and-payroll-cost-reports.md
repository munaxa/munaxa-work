# ADR-0091 — Tax lists and payroll cost are reports over finalized runs, without identifier values

**Status** Accepted by implementation (owner request of 8 Dec 2026)
**Date** 2026-12-08
**Author** Munaxa Work engineering
**Approval** Owner, 8 Dec 2026, on the payroll accountant/legal gap list ("Start building them
all"). Independent security review before merge.

## Context

An employer in Jordan withholds income tax and the national contribution every month, sends it to
the Income and Sales Tax Department and files a list of what it withheld, monthly and once a year.
It also pays Social Security on a monthly bill. Work already had a per-run Social Security report
(employee and company share per person, ADR of the HR reports, 7 Dec 2026). It had nothing for
income tax and nothing that added several months up, so an accountant could not see the year's
withholding per employee or what each department cost.

We could not read the layout of the department's e-services forms from an official source, and the
owner's rule for this work is not to invent.

## Decision

1. **Three new Excel reports**, under the pay group of the Reports page and behind
   `payroll.export` (which the salary rule removes from anybody without the salary viewer role):
   - *Income tax withheld* (one pay run): per person gross, employee Social Security, income tax,
     national contribution and the total withheld; totals.
   - *Income tax for the year* (dates up to 366 days, company-wide): the same per person, added up
     over the finalized runs, with the number of runs counted.
   - *Payroll cost by department* (dates up to 366 days, department filter): gross plus the
     employer's Social Security share per department and month, as rows and side by side.
2. **Only finalized runs count, by the end of their pay period.** A reversed run is `reversed`
   and left out, so undone money is never counted; its correcting run counts in its own right.
3. **Income tax and the national contribution are told apart** by the line's `liabilityKind`
   (ADR-0090) and the Jordan pack's deduction codes, for lines booked before that field existed.
4. **Working lists, not the official forms.** Each file says so and tells the reader to check it
   with their accountant before filing.
5. **No national ID or Social Security numbers in these files.** Work never puts identifier values
   into a bulk download: People's own export is deliberately narrower than a profile for this
   reason, and reading a value is a recorded disclosure, one person at a time. The department's
   and the Corporation's systems already hold each employee's number.
6. **Never across currencies.** Rows and totals are per currency (a result is per employment and
   currency), and the yearly list counts distinct months paid, so a correction run or a second
   currency does not count a month twice (security review L-1).
7. **One read per 200 people, not per person.** `GET /payroll/runs/:id/deductions` returns a page
   of a run's results with their deduction lines, behind the same `payroll.read-result` as one
   result's lines, so a year of runs stays inside the API's rate limit (security review L-2).
8. **Department as on the last day.** A pay result records no department, so the cost report
   places each person where they are on the last chosen day, and says so.

## Consequences

- The accountant gets the monthly and yearly withholding figures and the cost by department from
  Work, from the same API reads the screens use and with the reader's own sign-in.
- Somebody filing still types or uploads the figures into the government systems. If the owner
  later wants the official layouts, they need the current forms from the accountant first.
- A person who changed department mid-year shows all their months under the new department.
- The yearly report reads each run in pages of 200; it is bounded by the same page ceilings as the
  other reports, which say when they cut.
