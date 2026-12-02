-- One standing decision per approver on a compensation change (security review 2 Dec, H-1).
--
-- A plan that requires two approvals requires two people. `compensation.decide` now refuses an
-- approver whose decision on the change still stands, but it decides that by reading first, so two
-- requests at once from the same approver could both pass. This index makes the database decide:
-- at most one original decision per approver per change. Reversals are not counted (a reversal
-- names the decision it reverses and may come from an approver who decided before), and neither
-- are deleted rows.
--
-- An original decision counts even after it is reversed, so an approver whose decision was reversed
-- leaves the next decision on that change to another approver (`compensation.decide` refuses the
-- same way, in words). If a tenant already holds two original decisions by one approver on one
-- change, the index build stops and names the key; the operator then soft-deletes the later
-- duplicate (setting deleted_at) after checking which one the approval state rests on.

create unique index compensation_approval_decision_one_per_approver
  on compensation_approval_decision (tenant_id, subject_kind, subject_id, decided_by)
  where reverses_decision_id is null and deleted_at is null;
