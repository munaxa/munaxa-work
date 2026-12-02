# ADR-0085 — Leave is approved in ordered steps a leave rule names

**Status** Accepted by implementation (owner decision of 2 Dec 2026)
**Date** 2026-12-02
**Author** Munaxa Work engineering
**Approval** Owner, 2 Dec 2026 (17:09 Amman): "first direct manager, second HR officer to check the
balance. For sick leave first company doctor or empty, second direct manager, third HR officer, or
make the workflow steps flexible." Independent security review before merge.
**Refines** the leave decision model of Phase 10 (a count of distinct approvers, any of whom could
decide in any order)

## Context

A leave rule (policy version) said only how many distinct people must approve. The manager decided
from the team screen and HR from the register, in any order; there was no company doctor and no
way to say "the HR officer checks the balance after the manager". Routing in general is
Workflow's, but leave decisions are recorded in Leave's own decision table (ADR-0045) and Workflow
is not wired to Leave.

## Decision

**A leave rule names its approval steps in order**, from three: `line_manager`, `hr` and
`company_doctor`, each at most once. When steps are named, their number is the number of approvals.
A rule defined with neither steps nor a count gets the owner's default route, direct manager then
HR officer, and migration 20261202162000 gives that route to every existing rule that requires
approval and named no steps (security review M-2). Only a rule that explicitly asks for a count
keeps the old count-only behaviour. Nobody decides their own leave at any step, even when somebody
else raised it for them, and their own leave never appears in their own queue (review M-1).

**A request copies its rule's steps when it is raised** (`leave_request.approval_steps`), so
changing a rule never re-routes a request already asked. Changing the steps of a published rule is
allowed (`leave.set-approval-steps`, behind `leave.policy.publish`) for that reason: it governs no
request in the past.

**Each step has its own door and decides only in turn.** The team screen is the line manager's door
(`step: line_manager`), the register's decision is HR's (`step: hr`), and the new company doctor's
door (`leave.decide-medical-request`, permission `leave.approve-medical`) is the doctor's. The door
sets the step; the caller never sends it. A decision out of turn is refused
(`not_your_approval_step`), and the existing rules still hold: never one's own request, never two
decisions by one person.

**The company doctor sees only their own queue**: requests whose current step is theirs, with the
employee's note (the medical check), the leave type's name and who asked. `leave.approve-medical`
is MFA-sensitive and is held only by the new Identity role `work-company-doctor`.

**Who is told.** The line manager is emailed when it becomes their turn (at submission, or when an
earlier step such as the doctor's passes, via `leave.request.step-approved`). HR and the doctor see
their turn on their own queue on the Leave screen: Work cannot list an Identity role's holders from
an event handler without a user's token.

**A rejected request releases its dates**, as a withdrawn or cancelled one always did. Before this,
a rejected day could never be asked for again; a migration releases the days of past rejections.

## Consequences

- HR sets steps per rule on Leave setup; new rules default to direct manager, then HR officer.
- The HR officer role approves leave (the HR step), as the owner asked.
- Requests raised before a rule had steps keep the old behaviour until decided.
- Escalation, delegation and time limits stay Workflow's; this is ordering, not a routing engine.
