-- Device numbers HR chose to ignore (owner, 22 Dec 2026): a fingerprint device often also holds
-- people who are not the company's employees (a third party's staff, visitors). HR marks such a
-- number "Ignore" on Attendance > Fingerprint devices; from then on Work answers its punches
-- `ignored`, the connector drops them from its queue on the customer's computer, and the number
-- leaves the list of numbers to fix. "Stop ignoring" undoes it for the punches still to come.
-- A number that later matches an employee is that employee's again: matching always wins.

alter table attendance_device_unmatched
  add column ignored_at timestamptz(6),
  add column ignored_by varchar(255);

comment on column attendance_device_unmatched.ignored_at is
  'When HR chose to ignore this number; its punches are then answered ignored and dropped.';
