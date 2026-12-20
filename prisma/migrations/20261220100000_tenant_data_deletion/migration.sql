-- Deleting a cancelled cloud customer's Work data (20 Dec 2026).
--
-- Munaxa's terms keep a cancelled customer's data export-only for 90 days, then delete it. Munaxa
-- Control keeps the clock; when the date passes it hands the deletion to this deployment, and the
-- deletion task (`apps/api/dist/cloud-deletion.js`, one copy, never the API) carries it out with
-- the two functions below, as the owner role. The runtime role `work_app` may run neither
-- (security review 20 Dec, M-2 and L-1): a fault in the internet-facing API cannot delete a company.
--
--   * `app_close_tenant(tenant, actor)` records the closure in `tenant_closure` and removes the
--     tenant's organisation binding, so no token resolves to the company any more (ADR-0080).
--     Nothing else is touched. A second call answers the first closure's time. Only a company
--     Control's New customer made (its binding written by `app_set_up_cloud_tenant`, `cloud-setup:`)
--     is ever closed (review L-2): one an operator bound by hand is refused, `not_a_cloud_tenant`.
--   * `app_purge_tenant(tenant)` deletes every row the tenant has, in every table, at least one
--     hour after it was closed (so a closure is always visible, and never instant, before a purge),
--     then the memberships, then each workforce user who belongs to no other company. The
--     closure row stays as the record that the tenant existed and was deleted: its id and times,
--     nothing about the customer.
--
-- Both run as their owner (the migration role, itself subject to the forced row-level security)
-- with the tenant set transaction-locally, so neither can reach another tenant's rows.
--
-- About 35 triggers keep finalised records unchangeable (payroll results, issued letters, audit
-- events...). They now carry `WHEN (NOT app_purging(old.tenant_id))`: they stand aside only
-- inside the one transaction in which `app_purge_tenant` is deleting that tenant, which it marks
-- by writing the transaction's id into the tenant's closure row. `work_app` cannot write that row,
-- so it cannot mark a transaction of its own. A later migration that adds such a trigger without
-- the clause makes a purge fail (reported to Control), never pass silently.

-- `created_at`/`created_by` are when and by which deletion the tenant was closed.
create table if not exists tenant_closure (
  id          uuid         primary key default app_uuid_v7(),
  tenant_id   uuid         not null,
  purged_at   timestamptz,
  purge_txid  bigint,
  rows_purged bigint,
  created_at  timestamptz  not null default now(),
  created_by  varchar(255) not null,
  updated_at  timestamptz  not null default now(),
  updated_by  varchar(255) not null,
  deleted_at  timestamptz,
  deleted_by  varchar(255),
  version     integer      not null default 1,
  constraint tenant_closure_tenant_key unique (tenant_id)
);

call app_protect_table('tenant_closure');

-- Read under row-level security like any table; only the two functions below write it.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'work_app') then
    execute 'revoke insert, update, delete, truncate on tenant_closure from work_app';
  end if;
end $$;

-- True only inside the transaction `app_purge_tenant` is purging this tenant in.
create or replace function app_purging(p_tenant uuid)
  returns boolean
  language sql
  stable
  security definer
  set search_path = pg_catalog, public, pg_temp
as $body$
  select exists (
    select 1
      from public.tenant_closure c
     where c.tenant_id = p_tenant
       and c.purge_txid is not null
       and c.purge_txid = txid_current()
  )
$body$;

-- Every row-level trigger on a tenant table that fires on UPDATE or DELETE (and not on INSERT, where
-- there is no `old`) stands aside for the purge, and for nothing else.
do $$
declare
  r     record;
  v_def text;
begin
  for r in
    select t.tgname, c.oid::regclass as rel, pg_get_triggerdef(t.oid) as def
      from pg_trigger t
      join pg_class c on c.oid = t.tgrelid
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and not t.tgisinternal
       and (t.tgtype & 1) = 1
       and (t.tgtype & 4) = 0
       and (t.tgtype & (8 | 16)) <> 0
       and t.tgqual is null
       and exists (
         select 1 from pg_attribute a
          where a.attrelid = c.oid and a.attname = 'tenant_id' and not a.attisdropped
       )
  loop
    v_def := regexp_replace(
      r.def,
      ' FOR EACH ROW EXECUTE ',
      ' FOR EACH ROW WHEN (NOT public.app_purging(old.tenant_id)) EXECUTE '
    );
    if v_def = r.def then
      raise exception 'Cannot add the purge clause to trigger % on %', r.tgname, r.rel;
    end if;
    execute format('drop trigger %I on %s', r.tgname, r.rel);
    execute v_def;
  end loop;
end $$;

create or replace function app_close_tenant(p_tenant uuid, p_actor varchar)
  returns table (closed_at timestamptz, purged_at timestamptz)
  language plpgsql
  volatile
  security definer
  set search_path = pg_catalog, public, pg_temp
as $body$
declare
  v_previous text := current_setting('app.tenant_id', true);
begin
  if p_tenant is null or coalesce(p_actor, '') !~ '^cloud-deletion:[A-Za-z0-9._:-]{1,200}$' then
    raise exception using errcode = 'P0001', message = 'invalid';
  end if;
  perform set_config('app.tenant_id', p_tenant::text, true);

  if not exists (select 1 from public.tenant_closure c where c.tenant_id = p_tenant)
     and not exists (select 1 from public.tenant_platform_binding b
                      where b.tenant_id = p_tenant and b.created_by like 'cloud-setup:%') then
    perform set_config('app.tenant_id', coalesce(v_previous, ''), true);
    raise exception using errcode = 'P0001', message = 'not_a_cloud_tenant';
  end if;

  insert into public.tenant_closure (tenant_id, created_by, updated_by)
  values (p_tenant, p_actor, p_actor)
  on conflict (tenant_id) do nothing;
  -- No token resolves to the company from now on (app_bound_memberships_of needs the binding).
  delete from public.tenant_platform_binding b where b.tenant_id = p_tenant;

  return query
    select c.created_at, c.purged_at from public.tenant_closure c where c.tenant_id = p_tenant;
  perform set_config('app.tenant_id', coalesce(v_previous, ''), true);
end
$body$;

create or replace function app_purge_tenant(p_tenant uuid)
  returns table (outcome varchar, rows_purged bigint)
  language plpgsql
  volatile
  security definer
  set search_path = pg_catalog, public, pg_temp
as $body$
declare
  v_previous text := current_setting('app.tenant_id', true);
  v_closure  public.tenant_closure%rowtype;
  v_left     oid[];
  v_ready    oid[];
  v_rel      oid;
  v_count    bigint;
  v_total    bigint := 0;
  v_progress boolean;
  v_round    int := 0;
begin
  if p_tenant is null then
    raise exception using errcode = 'P0001', message = 'invalid';
  end if;
  perform set_config('app.tenant_id', p_tenant::text, true);
  -- One purge of a tenant at a time.
  perform pg_advisory_xact_lock(hashtextextended('app_purge_tenant|' || p_tenant::text, 0));

  select * into v_closure from public.tenant_closure c where c.tenant_id = p_tenant for update;
  if not found then
    perform set_config('app.tenant_id', coalesce(v_previous, ''), true);
    return query select 'not-closed'::varchar, 0::bigint;
    return;
  end if;
  if v_closure.purged_at is not null then
    perform set_config('app.tenant_id', coalesce(v_previous, ''), true);
    return query select 'purged'::varchar, coalesce(v_closure.rows_purged, 0);
    return;
  end if;
  if v_closure.created_at > now() - interval '1 hour' then
    perform set_config('app.tenant_id', coalesce(v_previous, ''), true);
    return query select 'too-soon'::varchar, 0::bigint;
    return;
  end if;

  -- Marks this transaction as the purge of this tenant: the guarded triggers stand aside in it.
  update public.tenant_closure c
     set purge_txid = txid_current(), updated_at = now(), version = c.version + 1
   where c.tenant_id = p_tenant;

  -- Every table with a tenant column, but the closure itself and the memberships (last, below).
  select coalesce(array_agg(c.oid), '{}') into v_left
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relkind in ('r', 'p')
     and not c.relispartition
     and c.relname not in ('tenant_closure', 'tenant_membership')
     and exists (
       select 1 from pg_attribute a
        where a.attrelid = c.oid and a.attname = 'tenant_id' and not a.attisdropped
     );

  -- Children before parents: a table goes once no other table still to be emptied refers to it.
  -- When only tables that refer to each other remain, each is tried anyway.
  while cardinality(v_left) > 0 loop
    v_round := v_round + 1;
    if v_round > 100 then
      raise exception using errcode = 'P0001', message = 'purge_blocked';
    end if;
    select coalesce(array_agg(t), '{}') into v_ready
      from unnest(v_left) as t
     where not exists (
       select 1 from pg_constraint k
        where k.contype = 'f' and k.confrelid = t and k.conrelid <> t and k.conrelid = any(v_left)
     );
    if cardinality(v_ready) = 0 then
      v_ready := v_left;
    end if;
    v_progress := false;
    foreach v_rel in array v_ready loop
      begin
        execute format('delete from %s where tenant_id = $1', v_rel::regclass) using p_tenant;
        get diagnostics v_count = row_count;
        v_total := v_total + v_count;
        v_left := array_remove(v_left, v_rel);
        v_progress := true;
      exception when foreign_key_violation then
        null;
      end;
    end loop;
    if not v_progress then
      raise exception using errcode = 'P0001', message = 'purge_blocked',
        detail = (select string_agg(t::regclass::text, ', ') from unnest(v_left) as t);
    end if;
  end loop;

  -- The memberships, and in the same statement each workforce user who belongs to no other
  -- company: the same snapshot still shows them as members here, which the row-level security on
  -- workforce_user requires, and the foreign key is checked once both are gone.
  with lonely as (
    select m.workforce_user_id
      from public.tenant_membership m
     where m.tenant_id = p_tenant
       and public.app_memberships_elsewhere(m.workforce_user_id, p_tenant) = 0
  ), gone as (
    delete from public.tenant_membership m where m.tenant_id = p_tenant returning m.id
  ), users as (
    delete from public.workforce_user u where u.id in (select workforce_user_id from lonely)
    returning u.id
  )
  select (select count(*) from gone) + (select count(*) from users) into v_count;
  v_total := v_total + v_count;

  update public.tenant_closure c
     set purged_at = now(), purge_txid = null, rows_purged = v_total, updated_at = now(),
         version = c.version + 1
   where c.tenant_id = p_tenant;
  perform set_config('app.tenant_id', coalesce(v_previous, ''), true);
  return query select 'purged'::varchar, v_total;
end
$body$;

-- How many memberships, in any state, a workforce user has in companies other than this one. The
-- purge must not delete a person another company still refers to, and the owner cannot see other
-- tenants' memberships: like `app_memberships_of` (ADR-0077) this is owned by
-- `work_membership_resolver`, which reads the two tables and can do nothing else. It answers a
-- number, never a row.
create or replace function app_memberships_elsewhere(p_workforce_user uuid, p_tenant uuid)
  returns bigint
  language sql
  stable
  security definer
  set search_path = pg_catalog, public, pg_temp
as $body$
  select count(*)
    from public.tenant_membership m
   where m.workforce_user_id = p_workforce_user
     and m.tenant_id <> p_tenant
$body$;

-- Only the purge needs it: closed to everyone, then opened (by its new owner) to the migration
-- role alone, which owns `app_purge_tenant`.
revoke execute on function app_memberships_elsewhere(uuid, uuid) from public;

do $$
declare
  v_migrator name := current_user;
begin
  if (select r.rolname
        from pg_proc p join pg_roles r on r.oid = p.proowner
       where p.proname = 'app_memberships_elsewhere') <> 'work_membership_resolver' then
    if not pg_has_role(current_user, 'work_membership_resolver', 'SET') then
      execute format(
        'grant work_membership_resolver to %I with inherit false, set true', current_user);
    end if;
    execute 'grant create on schema public to work_membership_resolver';
    execute 'alter function app_memberships_elsewhere(uuid, uuid) owner to work_membership_resolver';
    execute 'revoke create on schema public from work_membership_resolver';
  end if;
  if not has_function_privilege(v_migrator, 'app_memberships_elsewhere(uuid, uuid)', 'EXECUTE') then
    execute 'set local role work_membership_resolver';
    execute format('grant execute on function app_memberships_elsewhere(uuid, uuid) to %I', v_migrator);
    execute 'reset role';
  end if;
end $$;

-- The deletion task's alone (review M-2, L-1): closed to everyone, and to the runtime role, whose
-- standing grant (deploy/aws/runtime-grants.sql) revokes them again after granting all functions.
-- Their owner, the role the deletion task runs as, keeps them.
revoke execute on function app_close_tenant(uuid, varchar) from public;
revoke execute on function app_purge_tenant(uuid) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'work_app') then
    execute 'revoke execute on function app_close_tenant(uuid, varchar) from work_app';
    execute 'revoke execute on function app_purge_tenant(uuid) from work_app';
  end if;
end $$;
