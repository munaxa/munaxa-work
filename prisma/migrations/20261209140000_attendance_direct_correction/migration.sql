-- HR corrects a punch directly (owner, 9 Dec 2026: "HR fixes it directly"). An HR officer or HR
-- administrator adds, changes or removes a punch with a reason; it applies at once and the day is
-- recalculated. It is still a correction row with its own history: the person who made it is both
-- the one who asked and the one who decided, which the self-approval check refused. That check now
-- allows it only for a row marked as applied directly, which only the direct command writes.

alter table attendance_correction_request
  add column applied_directly boolean not null default false;

alter table attendance_correction_request
  drop constraint attendance_correction_self_approval_check;
alter table attendance_correction_request
  add constraint attendance_correction_self_approval_check
    check (decided_by is null or decided_by <> requested_by or applied_directly);

-- A direct correction is applied the moment it is written: never left requested or approved.
alter table attendance_correction_request
  add constraint attendance_correction_direct_check
    check (not applied_directly or state = 'applied');
