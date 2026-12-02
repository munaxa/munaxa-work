-- A rejected leave request blocks nothing (new-customer test, 2 Dec 2026). Rejection now releases
-- the request's days, as withdrawal and cancellation always did; this releases the days of the
-- requests rejected before that, so those dates can be asked for again.
--
-- Every tenant's rows have to be reached, and both tables are under FORCE ROW LEVEL SECURITY,
-- which binds their owner too with no tenant in context. As in 20261130170000, the owner lifts
-- FORCE for the one statement and restores it inside the same `do` block, so a failure rolls the
-- NO FORCE back with it and neither table is ever left without FORCE.

do $$
begin
  execute 'alter table leave_request no force row level security';
  execute 'alter table leave_request_day no force row level security';
  update leave_request_day d
     set deleted_at = now(), updated_at = now(), version = d.version + 1
    from leave_request q
   where q.id = d.leave_request_id
     and q.tenant_id = d.tenant_id
     and q.state = 'rejected'
     and d.deleted_at is null;
  execute 'alter table leave_request_day force row level security';
  execute 'alter table leave_request force row level security';
end
$$;
