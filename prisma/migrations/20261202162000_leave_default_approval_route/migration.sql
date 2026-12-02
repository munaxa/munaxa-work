-- The owner's default route for leave (2 Dec 2026; security review M-2 on work#103): a leave rule
-- that asks for approval but names no steps is now decided by the direct manager, then the HR
-- officer. Before this, such a rule took any approvals counted, so the HR officer's new
-- `leave.approve` let one HR officer approve any request alone. Rules with no approval, and rules
-- already given steps, are left as they are. Requests already raised keep what they were raised
-- with, as a changed rule always does.
--
-- leave_policy is under FORCE ROW LEVEL SECURITY; as in 20261202161000, FORCE is lifted for the one
-- statement and restored inside the same `do` block.

do $$
begin
  execute 'alter table leave_policy no force row level security';
  update leave_policy
     set approval_steps = array['line_manager', 'hr']::text[],
         approvals_required = 2,
         updated_at = now(),
         version = version + 1
   where approval_required
     and cardinality(approval_steps) = 0
     and status in ('draft', 'published')
     and deleted_at is null;
  execute 'alter table leave_policy force row level security';
end
$$;
