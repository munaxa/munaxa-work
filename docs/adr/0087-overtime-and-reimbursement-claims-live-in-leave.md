# ADR-0087 — Overtime and reimbursement claims live in Leave, approval only

**Status** Accepted by implementation (owner request of 2 Dec 2026)
**Date** 2026-12-02
**Author** Munaxa Work engineering
**Approval** Owner, 2 Dec 2026: "Under requests we should have along side with hourly leaves and
leaves, overtime, reimbursement". On the decision card the owner chose **"No, approval only for
now"**: an approved claim is not paid by payroll automatically. Independent security review before
merge.

## Context

Employees ask for leave and hourly leave in the portal and the app. They also need to claim
overtime they worked (the day, from and to time, a project, a reason, a document) and to ask to be
paid back for money they spent for the company (a type such as fuel or travel, the day, the
amount, a receipt, a note). Both are requests decided by people in order, exactly like leave
(ADR-0085), and both carry documents that only the right people may open (ADR-0086).

## Decision

**Claims are part of the Leave module**, beside leave requests, and reuse its permissions, its
ordered steps and its document store. No new module, no new permission, no new role.

- `leave_claim_type`: what a company offers, of kind `overtime` or `expense`, with a name in
  English and Arabic, the steps that decide it in order (`line_manager`, `hr`, or both; default
  manager then HR), whether a document is required, and for expenses the currency (default JOD).
  HR adds the usual set in one click (three overtime types, five expense types) and renames,
  re-routes or switches them off.
- `leave_claim`: one claim for one job and one day. Overtime holds from and to minutes (at most
  16 hours, end after start); an expense holds an amount with the currency's own decimals, more
  than zero and at most 1,000,000. No date in the future, none older than 366 days. The claim
  copies its type's steps when made, so changing a type never re-routes a claim already made.
- `leave_claim_decision`: one row per step, in order. Nobody decides their own claim (also refused
  by the database), nobody decides one claim twice, and each step decides only through its own
  door: the direct manager from the team screens (`leave.approve-team`, direct reports only), the
  HR officer from the admin screens (`leave.approve`).
- A document is uploaded first (`POST me/leave/documents`) and claimed once by the claim, with the
  same checks as ADR-0086. `leave_request_attachment.leave_claim_id` is added; a file belongs to a
  leave request or a claim, never both. The employee, their direct manager and HR open it, each
  through their own door.

**Approval only.** Nothing here has a rate, an hourly price or a payroll line. HR adds an approved
claim to pay by hand; every screen says so.

## Consequences

- Employee portal and app: Overtime and Reimbursement beside leave, and My claims with "take it
  back" while waiting. Manager portal: team claims with Approve or Reject and the document. Admin:
  `/leave/claims` with HR's queue, other recent claims, and the claim types.
- 5 Dec 2026 (owner: "reimbursement and overtime should have workflow approval that can be set
  like leaves, and in the app should be like leaves when pressed"): the steps were already set per
  claim type by HR. The app now opens a claim exactly as it opens a leave request: what was claimed,
  each step in order with its answer, day and note, and "Take it back" while it waits. The direct
  manager answers a direct report's claim on My team and the Home approvals count includes it; the
  HR screen shows where each step of a claim stands. No server rule changed.
- Payroll is unchanged. Paying approved claims automatically is a later decision for the owner.

## Alternatives considered

- **A separate Claims module.** Rejected for now: it would duplicate the step engine, the document
  store and the permissions, for the same people deciding the same way.
- **Pay approved claims through payroll.** Not chosen by the owner for now.
