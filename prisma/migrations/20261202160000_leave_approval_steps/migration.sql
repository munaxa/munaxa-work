-- Ordered leave approval steps (owner decision, 2 Dec 2026): each leave rule names who decides,
-- in order, from the direct manager, an HR approver and the company doctor. A request copies its
-- rule's steps when it is raised, so changing a rule never re-routes a request already asked.
-- Empty keeps the older behaviour: any approver, counted.

alter table leave_policy
  add column approval_steps text[] not null default '{}';

alter table leave_request
  add column approval_steps text[] not null default '{}';

alter table leave_policy
  add constraint leave_policy_approval_steps_check check (
    approval_steps <@ array['line_manager', 'hr', 'company_doctor']::text[]
    and (cardinality(approval_steps) = 0 or cardinality(approval_steps) = approvals_required)
  );

alter table leave_request
  add constraint leave_request_approval_steps_check check (
    approval_steps <@ array['line_manager', 'hr', 'company_doctor']::text[]
    and (cardinality(approval_steps) = 0 or cardinality(approval_steps) = approvals_required)
  );
