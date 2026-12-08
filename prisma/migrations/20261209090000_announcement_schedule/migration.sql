-- Planned announcements go out on time (owner, 8 Dec 2026, 21:31 UTC: "Yes").
--
-- Until now a planned announcement was released by the first read after its time (ADR-0097),
-- because nothing in Work ran on its own. The API now checks once a minute. To check, it must ask
-- "which companies have an announcement that is due?" before any company is in context, and every
-- table is under FORCE ROW LEVEL SECURITY, so the application role cannot see that across tenants.
--
-- The answer is one function in the shape ADR-0077 set for membership resolution, with its own role
-- rather than widening the resolver's reach (its tests pin it to three tables):
--
--   * `work_announcement_scheduler` owns the function and nothing else: NOLOGIN, NOBYPASSRLS, no
--     attribute of any kind, SELECT on `announcement` only.
--   * One `for select` policy, `to` that role alone, shows it planned rows only. Nobody else's
--     reach changes; `work_app` is not a member of it.
--   * The function returns tenant identifiers and nothing else: no title, no text, no audience.
--     The release itself then runs per tenant under a machine context, through the ordinary
--     tenant policy, exactly as a reader's release does.
--   * It takes no argument: "due" is the database's own now(), so a caller cannot widen it to
--     announcements planned for later (security review L-1). Longest waiting first, so a company
--     that keeps failing cannot hold the others back (L-3).
--   * EXECUTE is not PUBLIC: the runtime role `work_app` and the migration role keep it.

-- Every API copy asks once a minute across all companies: this index answers it without a scan.
create index announcement_schedule_due_idx on announcement (publish_at, tenant_id)
  where state = 'scheduled' and deleted_at is null;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'work_announcement_scheduler') then
    create role work_announcement_scheduler
      nologin nosuperuser nobypassrls nocreatedb nocreaterole noreplication;
  end if;
end $$;

-- SET (for the ownership transfer) without INHERIT, so the migration role gains no reach.
do $$ begin
  if not pg_has_role(current_user, 'work_announcement_scheduler', 'SET') then
    execute format(
      'grant work_announcement_scheduler to %I with inherit false, set true', current_user);
  end if;
exception when insufficient_privilege then
  raise exception using
    message = 'Cannot administer role work_announcement_scheduler.',
    detail  = 'It exists in this cluster and was created by another role, so this migration role '
              || 'holds no ADMIN option on it.',
    hint    = 'Grant it: GRANT work_announcement_scheduler TO <migration role> WITH ADMIN OPTION, '
              || 'INHERIT FALSE, SET TRUE. See ADR-0077.';
end $$;

grant usage on schema public to work_announcement_scheduler;
grant select on public.announcement to work_announcement_scheduler;

drop policy if exists announcement_schedule on public.announcement;
create policy announcement_schedule on public.announcement
  for select to work_announcement_scheduler
  using (state = 'scheduled' and deleted_at is null);

grant create on schema public to work_announcement_scheduler;

do $$
declare
  v_migrator text := current_user;
begin
  execute 'set role work_announcement_scheduler';

  create or replace function app_announcement_due_tenants()
    returns table (tenant_id uuid)
    language sql
    stable
    security definer
    set search_path = pg_catalog, public, pg_temp
  as $body$
    select a.tenant_id
      from public.announcement a
     where a.state = 'scheduled'
       and a.publish_at <= pg_catalog.now()
       and a.deleted_at is null
     group by a.tenant_id
     order by pg_catalog.min(a.publish_at), a.tenant_id
     limit 1000
  $body$;

  comment on function app_announcement_due_tenants() is
    'Which tenants have a planned announcement due now, longest waiting first, for the once-a-minute release '
    '(ADR-0097). Owned by work_announcement_scheduler, which cannot log in and reads planned '
    'announcements only. Returns identifiers, never data.';

  revoke execute on function app_announcement_due_tenants() from public;
  if exists (select 1 from pg_roles where rolname = 'work_app') then
    grant execute on function app_announcement_due_tenants() to work_app;
  end if;
  execute format(
    'grant execute on function app_announcement_due_tenants() to %I', v_migrator);

  execute 'reset role';
end $$;

revoke create on schema public from work_announcement_scheduler;
