# Architecture Decision Records

ADR-0001 to ADR-0020 are the founding decisions, recorded in
[`work prompts/26_ARCHITECTURE_DECISION_RECORDS.md`](../../work%20prompts/26_ARCHITECTURE_DECISION_RECORDS.md).
Every decision made from implementation onward is recorded here as its own file, numbered
from ADR-0021.

An ADR is never modified silently. A superseded ADR keeps its file and gains a `Superseded by`
line; the decision that replaced it is a new record.

| ADR                                              | Title                             | Status   |
| ------------------------------------------------ | --------------------------------- | -------- |
| [0021](0021-engineering-standards-enforcement.md) | Engineering standards enforcement | Accepted |
| [0022](0022-master-instructions-enforcement.md)   | Master instructions enforcement   | Accepted |
| [0029](0029-ecosystem-file-naming.md)             | File naming follows the ecosystem | Accepted |
| [0030](0030-tenant-isolation.md)                  | Tenant isolation                  | Accepted |
| [0031](0031-android-host-project.md)              | The Android host project          | Accepted |
| [0032](0032-tenant-resolution-from-membership.md) | Tenant resolution from membership | Accepted |
| [0033](0033-tenant-less-workforce-user.md)        | The tenant-less workforce user    | Accepted |
| [0034](0034-hierarchy-as-typed-nodes.md)          | The hierarchy is one node table, not nine | Accepted |
| [0035](0035-country-from-legal-entity.md)         | A country belongs to a legal entity, never a tenant | Accepted |
| [0036](0036-tenant-settings-owned-by-organization.md) | Tenant settings owned by Organization | Accepted |
| [0037](0037-legal-name-is-effective-dated.md)    | A person's legal name is effective-dated; every other attribute is not | Accepted |
| [0038](0038-personal-data-protection.md)         | How personal data is protected in People | Accepted |
| [0039](0039-employment-number.md)                | The employment number is generated, tenant-scoped, immutable and never reused | Accepted |
| [0040](0040-employment-lifecycle.md)             | The employment lifecycle, and why "on leave" belongs to Leave | Accepted |
| [0041](0041-work-location-is-not-modelled.md)    | Work location is not modelled, and no false relationship stands in for it | Accepted |
| [0042](0042-how-employment-references-another-module.md) | How Employment references another module: one foreign key, one published query, one gap | Accepted |
| [0043](0043-bounded-service-grant.md)            | The bounded service grant | Accepted |
| [0044](0044-a-candidate-is-not-a-person.md)      | A candidate is not a person | Accepted |
| [0045](0045-requisition-approval-is-real.md)     | A requisition approval is made by a named human, not by an adapter | Accepted |
| [0046](0046-the-hire-is-a-saga.md)               | The hire is a saga with a recoverable state, not a distributed transaction | Accepted |
| [0047](0047-onboarding-owns-no-employment-fact.md) | Onboarding owns no employment fact, and creates neither a Person nor an Employment | Accepted |
| [0048](0048-plan-versions-are-immutable.md)      | A plan version is immutable once published, and an instance copies its tasks at creation | Accepted |
| [0049](0049-onboarding-is-not-a-workflow-engine.md) | Onboarding is a checklist with one predecessor per task, not a workflow engine | Accepted |
| [0050](0050-onboarding-starts-by-command-not-by-event.md) | An onboarding is started by an idempotent command and guaranteed by reconciliation, never by an event | Accepted |
| [0051](0051-attendance-owns-no-employment-fact.md) | Attendance owns no employment fact, and attaches to an employment rather than to a person | Accepted |
| [0052](0052-a-raw-time-event-is-immutable.md)    | A raw time event is immutable, and a correction inserts rather than edits | Accepted |
| [0053](0053-recalculation-is-found-by-asking.md) | Recalculation is found by asking, not by being told | Accepted |
| [0054](0054-attendance-produces-candidate-minutes.md) | Attendance produces candidate minutes, never money, and freezes them in sequence | Accepted |
| [0055](0055-the-schedule-owns-the-time-zone.md)  | The schedule owns the time zone, and a punch coordinate is evidence rather than a work location | Accepted |
| [0056](0056-leave-unknown-is-not-leave-none.md)  | "Leave unknown" is not "no leave", and Attendance refuses to collapse them | Accepted |
| [0057](0057-a-vendor-is-not-a-source.md)         | A vendor is not a source: devices reach Attendance through a normalized contract | Accepted |
| [0058](0058-attendance-pulls-leave-changes.md)   | Attendance pulls leave changes; Leave never writes to Attendance | Accepted |
| [0059](0059-the-leave-ledger-is-authoritative.md) | The leave ledger is authoritative; the balance is a projection | Accepted |
| [0060](0060-leave-ships-no-statutory-content.md) | Leave ships no statutory content, and approval is recorded rather than delegated | Accepted |
| [0061](0061-money-carries-its-currency-exponent.md) | Money is integer minor units carrying its own currency exponent | Accepted |
| [0062](0062-compensation-states-entitlement.md)  | Compensation states entitlement; Payroll determines payment | Accepted |
| [0063](0063-a-compensation-change-supersedes.md) | A compensation change supersedes; a pay grade is not a job grade | Accepted |
| [0064](0064-payroll-calculates-from-a-snapshot.md) | Payroll calculates from an immutable snapshot, never from a live source | Accepted |
| [0065](0065-a-candidate-is-not-an-approved-fact.md) | A candidate is not an approved fact, and configuration cannot promote one | Accepted |
| [0066](0066-finalized-payroll-is-immutable-at-the-table.md) | Finalized payroll is immutable at the table, not only in the code | Accepted |
| [0067](0067-payroll-publishes-outputs-and-posts-nothing.md) | Payroll publishes outputs and posts nothing, and an absent capability is named | Accepted |
| [0068](0068-a-rating-is-explained-from-a-snapshot.md) | A completed rating is explained from a snapshot, never from live configuration | Accepted |
| [0069](0069-a-score-is-an-integer-and-an-absence-is-not-a-zero.md) | A score is an integer, and work nobody assessed is excluded rather than scored zero | Accepted |
| [0070](0070-learning-owns-the-expiry-of-what-it-issues.md) | Learning owns the expiry of what it issues, and validity is derived rather than stored | Accepted |
| [0071](0071-a-recurring-requirement-is-computed-not-scheduled.md) | A recurring requirement is computed on demand, not scheduled, and its idempotency is an index | Accepted |
| [0072](0072-a-career-recommendation-is-advisory-and-writes-nothing.md) | A career recommendation is advisory, and Career writes nothing outside itself | Accepted |
| [0073](0073-a-decision-is-careers-an-observation-stays-where-it-was-made.md) | A decision is Career's; an observation stays where it was made | Accepted |
| [0074](0074-readiness-is-stated-by-a-person.md) | Readiness is stated by a person, and no formula is invented to replace them | Accepted |
| [0075](0075-next-route-segment-naming.md)       | A Next.js dynamic route segment is named by the router, and the gate checks the router's grammar | Accepted |
| [0076](0076-cross-product-authorization-contract.md) | How a Platform grant becomes a Work permission | Accepted |
| [0077](0077-membership-resolution-role.md)       | Membership resolution runs as a role that cannot log in | Accepted |
| [0078](0078-licence-gate-through-the-shared-licensing-contract.md) | Licences cap requests through the shared licensing contract | Accepted |
| [0079](0079-what-work-sells-modules-headcount-and-the-hosted-licence.md) | What Work sells: modules, headcount, and the hosted licence | Accepted |
| [0080](0080-grants-are-bound-to-their-organisation-and-sessions-are-checked.md) | A token's grants apply only in the tenant bound to its organisation, and its session is checked with Identity | Accepted |
| [0081](0081-grants-come-from-introspection-and-sensitive-permissions-need-a-second-factor.md) | Work's grants come from Identity's introspection answer, and sensitive permissions need a second factor | Accepted by implementation |
| [0082](0082-an-administrator-adds-an-employee-login-through-work.md) | A company administrator adds an employee's login through Work, and a person accepts an invitation before they are a member | Accepted by implementation |
| [0083](0083-staff-sign-in-with-their-employment-number.md) | Staff sign in with their organisation and employment number, and a login may have no email address | Accepted by implementation |
| [0084](0084-clock-in-is-checked-against-work-sites-a-company-draws.md) | An employee's own clock-in is checked against work sites a company draws | Accepted by implementation |
| [0085](0085-leave-is-approved-in-ordered-steps.md) | Leave is approved in ordered steps a leave rule names | Accepted by implementation |
| [0086](0086-leave-keeps-the-documents-attached-to-leave-requests.md) | Leave keeps the documents attached to leave requests | Accepted by implementation |
| [0087](0087-overtime-and-reimbursement-claims-live-in-leave.md) | Overtime and reimbursement claims live in Leave, approval only | Accepted by implementation |
| [0088](0088-salaries-are-seen-only-with-the-salary-role.md) | Salaries are seen only with the salary role | Accepted by implementation |
| [0089](0089-push-notifications-through-firebase-cloud-messaging.md) | Push notifications through Firebase Cloud Messaging | Accepted by implementation |
| [0090](0090-payroll-journal-and-statutory-checks.md) | The payroll journal books what an accountant posts, and the Jordan pack checks the law it can | Accepted by implementation |
| [0091](0091-tax-lists-and-payroll-cost-reports.md) | Tax lists and payroll cost are reports over finalized runs, without identifier values | Accepted by implementation |
| [0092](0092-approved-overtime-paid-by-payroll.md) | Approved overtime is paid by payroll on its own lines | Accepted by implementation |
| [0093](0093-untaken-annual-leave-paid-on-leaving.md) | Untaken annual leave is paid by payroll when the job ends | Accepted by implementation |
| [0094](0094-end-of-service-pay-and-its-tax.md) | End-of-service pay and the tax on it are worked out by the Jordan pack | Accepted by implementation |
| [0095](0095-loans-recorded-by-hr-deducted-by-payroll.md) | Loans and salary advances: HR records them, payroll deducts them | Accepted by implementation |
| [0096](0096-payroll-keeps-iban-for-the-bank-transfer-list.md) | Payroll keeps each employee's IBAN and writes the bank transfer list | Accepted by implementation |
| [0097](0097-announcements-without-a-read-count.md) | Company announcements, with no read count | Accepted by implementation |
| [0098](0098-payroll-pays-a-month-once-and-shows-what-to-review.md) | A month is paid once, review points are acknowledged, and the Jordan SSC wage follows the bylaw | Accepted by implementation |
| [0099](0099-iphone-host-project.md) | The iPhone host project is committed and checked as Xcode | Accepted by implementation |
| [0100](0100-payroll-matches-the-accountants-payslip.md) | Payroll matches the accountant's payslip: yearly-bracket tax, an allowance outside SSC, a provident fund | Accepted by implementation |
| [0101](0101-store-publishing-with-fastlane.md) | Store publishing with Fastlane, store pictures from the real screens | Accepted by implementation |
| [0102](0102-passkeys-in-work.md) | Passkeys in Munaxa Work: the company's sign-in setting, the app and the websites | Accepted by implementation |

Every ADR states: decision, reason, consequences, alternatives considered, date, author and
approval status.
