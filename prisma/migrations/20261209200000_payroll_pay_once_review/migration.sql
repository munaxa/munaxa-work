-- A month is paid once, and nobody approves what they were not shown (independent payroll audit,
-- 9 Dec 2026, findings N-1, N-2 and 11).
--
-- 1. A reversal run is now written already finalized, with no results: it records the undo and pays
--    nothing. Before this it was written as a draft, held the period's one open slot, and the next
--    "Calculate" filled it with positive lines that paid the month a second time. Any reversal still
--    open from before is closed here: one with no results becomes the finished record it should
--    have been; one somebody already calculated into is marked failed, so it can never be approved
--    or finalized. Its rows stay for the audit trail.
--
-- 2. An approval records the review list the approver acknowledged: the digest of that list and how
--    many people were on it. Empty on decisions made before this, and when a run had nothing to
--    review.

update payroll_run
   set status = 'finalized',
       finalized_at = created_at,
       finalized_by = created_by,
       updated_at = now(),
       updated_by = 'migration:20261209200000',
       version = version + 1
 where run_kind = 'reversal'
   and deleted_at is null
   and status in ('draft', 'calculating', 'calculated', 'stale', 'approved')
   and result_count = 0
   and not exists (
     select 1 from payroll_result r where r.payroll_run_id = payroll_run.id and r.deleted_at is null
   );

update payroll_run
   set status = 'failed',
       failure_reason = 'reversal_record_was_calculated',
       updated_at = now(),
       updated_by = 'migration:20261209200000',
       version = version + 1
 where run_kind = 'reversal'
   and deleted_at is null
   and status in ('draft', 'calculating', 'calculated', 'stale', 'approved');

alter table payroll_approval_decision
  add column review_digest varchar(16),
  add column review_count integer,
  add constraint payroll_approval_decision_review_check
    check ((review_digest is null) = (review_count is null) and (review_count is null or review_count > 0));
