-- One holder per job (security review 02, Addendum 2, L-2).
--
-- Linking a job, and adding an employee login, both refuse a job another member already holds
-- (`identity.employment_has_another_login`), but they decide that by reading first. Two requests
-- at once both read "nobody" and both insert, and the job then has two people signing in as it.
-- This index makes the database the one that decides: at most one live link per employment in a
-- tenant, whatever the holder's membership status. A suspended or ended member's job that is still
-- linked has to be unlinked before it is given to someone else.
--
-- Existing duplicates are not resolved here, because which person keeps the job is a decision for
-- the tenant's administrator. The migration stops instead, naming how many jobs are affected; the
-- operator query is in docs/ADMINISTRATION.md (Jobs).
--
-- The count has to see every tenant (review 02 Addendum 3, L-B). `employment_link` is under FORCE
-- ROW LEVEL SECURITY, which binds its owner too, and no tenant is in context here, so a plain
-- count as the deployed (NOBYPASSRLS) migration owner sees no rows at all. The owner lifts FORCE
-- for the one count and restores it before anything else happens, all inside this one `do`
-- statement: a statement is atomic, so if anything in it fails, the NO FORCE is rolled back with
-- it and the table is never left without FORCE. Under a superuser, FORCE does not apply anyway.

do $$
declare
  duplicated integer;
begin
  execute 'alter table employment_link no force row level security';
  select count(*) into duplicated
    from (
      select tenant_id, employment_id
        from employment_link
       where status = 'linked' and deleted_at is null
       group by tenant_id, employment_id
      having count(*) > 1
    ) as held_twice;
  execute 'alter table employment_link force row level security';
  if duplicated > 0 then
    raise exception 'employment_link_one_holder: % job(s) are linked to more than one member; unlink the extra holders first', duplicated;
  end if;
end
$$;

create unique index employment_link_one_holder_key
  on employment_link (tenant_id, employment_id)
  where status = 'linked' and deleted_at is null;
