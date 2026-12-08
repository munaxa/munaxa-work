# ADR-0094 — End-of-service pay and the tax on it are worked out by the Jordan pack

**Status** Accepted by implementation (owner instruction of 8 Dec 2026)
**Date** 2026-12-08
**Author** Munaxa Work engineering
**Approval** Owner, 8 Dec 2026: build every accountant and legal item of the payroll gap audit
(munaxa-platform#382), "when not sure don't invent but make a deep research and check twice".
Independent security review before merge.

## Context

Until now an end-of-service gratuity (treatment `jo.end_of_service`) blocked the run with
`end_of_service_manual`: HR worked out both the amount and its tax by hand.

- **Labour Law No. 8 of 1996, Article 32**, read in two copies (jordan-lawyer.com and haqq.ai): a
  worker **not subject to the Social Security Law** whose service ends for any reason is owed one
  month of the **last wage** for each year of actual service, and a proportional amount for part of
  a year. For commission or piece pay the law uses the monthly average of the last 12 months. The
  Court of Cassation (7750/2018) holds that an employer paying Social Security owes no Article 32 pay.
- **Social Security Law No. 1 of 2014, Article 4(B)**: outside the law are (1) members of the civil
  or military retirement laws, (2) non-Jordanian staff of foreign and international missions, and
  (3) workers whose work is not regular (under 16 days a month).
- **Income Tax Law, Article 4(a)(13)**, read in two copies (jordan-lawyer.com and sarhint): pay for
  service to 31/12/2009 is exempt; for 1/1/2010 to 31/12/2014 half is exempt; for service from
  1/1/2015 the first JOD 15,000 is exempt; the rest is taxed at 9%. Neither copy says how one
  amount is split across the periods.

## Decision

1. **New Social Security category `outside_ssc_other`** (rule `JO-SSC-006`, Art. 4(B)(2)-(3)). No
   contribution is deducted or paid, and every payslip carries review warning `outside_ssc_check`
   so the choice is checked against the evidence on file. HR picks it on the statutory profile.
2. **Article 32 pay** (rule `JO-LL-032`), only for that category, on the payslip of the period the
   job ends in: full fixed monthly pay for work on the last day × calendar days of service ÷ 365,
   rounded once to the fils. Line `jo-end-of-service`, treatment `jo.end_of_service`, with the days
   and wage in its sentence and review warning `end_of_service_check` (commission pay and periods
   without work are not visible to the pack). If HR already entered a gratuity, none is added.
3. **Tax on any gratuity** (rule `JO-IT-030-2019`, the law in force on the payment date), whether
   Article 32 pay or a contractual gratuity HR entered: the amount is shared by days of service
   across the three periods, the exemptions applied, and 9% withheld on the rest. Separate line
   `jo-eos-income-tax`, liability `income_tax`, so the journal and the tax lists count it. Review
   warning `end_of_service_tax_split_assumed` when the service spans more than one period, and
   `end_of_service_national_contribution` when the taxable part is above JOD 200,000 (the 1% is not
   worked out).
4. **Without service dates the run is still blocked** with `end_of_service_manual`, as before.

## Consequences

- Leavers outside Social Security are paid what Article 32 owes on their last payslip.
- Contractual gratuities no longer stop the run; their tax is on its own line for the accountant.
- Pack version 2026.12.08-3.

## Alternatives considered

- **Keep the manual block**: the owner asked for the item to be built.
- **Pay Article 32 to everyone leaving**: wrong in law for people under Social Security.
- **Apply the 15,000 to the whole amount, not the from-2015 share**: not what Article 4(a)(13) says.
