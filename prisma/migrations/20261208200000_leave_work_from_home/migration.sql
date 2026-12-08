-- Work from home as its own request, not a leave type (owner, 8 Dec 2026: "work from home must not
-- be a leave type"). It is a third kind of claim: the employee asks for a day, the same approval
-- steps decide it, no leave balance moves, and on an approved day the employee clocks in without
-- the site area check. Only the two kind checks change; no row is touched.

alter table leave_claim_type drop constraint leave_claim_type_kind_check;
alter table leave_claim_type
  add constraint leave_claim_type_kind_check check (kind in ('overtime', 'expense', 'remote_work'));

alter table leave_claim drop constraint leave_claim_kind_check;
alter table leave_claim
  add constraint leave_claim_kind_check check (kind in ('overtime', 'expense', 'remote_work'));

-- A day at home carries no times and no money.
alter table leave_claim
  add constraint leave_claim_remote_work_check
    check (kind <> 'remote_work' or (start_minute is null and end_minute is null and amount is null));
