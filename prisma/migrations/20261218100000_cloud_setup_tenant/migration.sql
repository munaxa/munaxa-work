-- Munaxa Control's "New customer" for Work in the cloud (17 Dec 2026).
--
-- The deployment makes a new customer's Work company itself: the tenant bound to the customer's
-- new Identity organisation (ADR-0080) and its first member, the owner Identity just made. Until now
-- only `scripts/bootstrap-tenant.mjs`, run as the owner role, could write a binding, because the
-- runtime role `work_app` may not (and still may not) write `tenant_platform_binding`.
--
-- `app_set_up_cloud_tenant` is the one way in for the runtime role, and it only ever ADDS:
--
--   * a NEW binding, for an organisation no Work tenant is bound to yet, with a new tenant id;
--   * the owner's workforce user and active membership in that new tenant;
--   * nothing else: no role, no grant, no business row.
--
-- A second call for the same organisation and the same owner answers `exists` with the same
-- tenant (a retry after a lost answer). An organisation already bound to a tenant the owner is not
-- an active member of answers `taken`. A person who already has an active workforce user is given
-- the new membership on that same workforce user (one account, many organisations; security review
-- M-2); only an inactive one answers `person_exists`. Bindings are never moved, revived or retired.
--
-- The issuer must be an https URL (review L-1). A binding naming an issuer this deployment does not
-- trust is inert: Work accepts tokens only from its own PLATFORM_AUTH_ISSUER, so nobody can sign
-- in to such a tenant.
--
-- It runs as its owner (the migration role, which owns these tables and is itself subject to the
-- forced row-level security), with the new tenant set transaction-locally exactly as
-- `PostgresUnitOfWork` and the bootstrap script set it.

create or replace function app_set_up_cloud_tenant(
  p_platform_issuer    varchar,
  p_platform_tenant_id varchar,
  p_platform_user_id   varchar,
  p_actor              varchar
)
  returns table (tenant_id uuid, outcome varchar)
  language plpgsql
  volatile
  security definer
  set search_path = pg_catalog, public, pg_temp
as $body$
declare
  v_tenant     uuid;
  v_user       uuid;
  v_previous   text := current_setting('app.tenant_id', true);
begin
  if coalesce(btrim(p_platform_issuer), '') = ''
     or coalesce(btrim(p_platform_tenant_id), '') = ''
     or coalesce(btrim(p_platform_user_id), '') = ''
     or length(p_platform_issuer) > 2048
     or p_platform_issuer !~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?(/[^[:space:]]*)?$'
     or length(p_platform_tenant_id) > 255
     or length(p_platform_user_id) > 255
     or coalesce(p_actor, '') !~ '^cloud-setup:[A-Za-z0-9._:-]{1,200}$' then
    return query select null::uuid, 'invalid'::varchar;
    return;
  end if;

  -- Serialise calls for one organisation, so two copies of the service cannot race each other.
  perform pg_advisory_xact_lock(hashtextextended(p_platform_issuer || '|' || p_platform_tenant_id, 0));

  -- The owner role is itself subject to the forced row-level security, so it cannot see another
  -- tenant's binding: the resolver's own lookup answers which tenant is bound (ADR-0077).
  v_tenant := public.app_bound_tenant_of(p_platform_issuer, p_platform_tenant_id);

  if v_tenant is not null then
    if exists (
      select 1
        from public.app_bound_memberships_of(p_platform_user_id, p_platform_issuer, p_platform_tenant_id) m
       where m.tenant_id = v_tenant
    ) then
      return query select v_tenant, 'exists'::varchar;
    else
      return query select v_tenant, 'taken'::varchar;
    end if;
    return;
  end if;

  v_tenant := public.app_uuid_v7();
  -- The person's existing workforce user, when they already work for another company here (M-2).
  select m.workforce_user_id into v_user
    from public.app_memberships_of(p_platform_user_id) m
   limit 1;
  perform set_config('app.tenant_id', v_tenant::text, true);

  begin
    insert into public.tenant_platform_binding
      (id, tenant_id, platform_issuer, platform_tenant_id,
       created_at, created_by, updated_at, updated_by, version)
    values
      (public.app_uuid_v7(), v_tenant, p_platform_issuer, p_platform_tenant_id,
       now(), p_actor, now(), p_actor, 1);
  exception when unique_violation then
    -- A retired binding for this organisation: never revived or replaced here.
    perform set_config('app.tenant_id', coalesce(v_previous, ''), true);
    return query select null::uuid, 'taken'::varchar;
    return;
  end;

  if v_user is null then
    v_user := public.app_uuid_v7();
    begin
      insert into public.workforce_user
        (id, platform_user_id, status, created_at, created_by, updated_at, updated_by, version)
      values
        (v_user, p_platform_user_id, 'active', now(), p_actor, now(), p_actor, 1);
    exception when unique_violation then
      -- An inactive workforce user for this person: never revived here. Nothing of this call is kept.
      raise exception using errcode = 'P0001', message = 'person_exists';
    end;
  end if;

  insert into public.tenant_membership
    (id, tenant_id, workforce_user_id, status, joined_at,
     created_at, created_by, updated_at, updated_by, version)
  values
    (public.app_uuid_v7(), v_tenant, v_user, 'active', now(), now(), p_actor, now(), p_actor, 1);

  perform set_config('app.tenant_id', coalesce(v_previous, ''), true);
  return query select v_tenant, 'created'::varchar;
end
$body$;

comment on function app_set_up_cloud_tenant(varchar, varchar, varchar, varchar) is
  'Munaxa Control''s New customer for Work in the cloud: a NEW Work tenant bound to an organisation '
  'no tenant is bound to yet, with its owner as the first active member (ADR-0080). Only adds; a '
  'retry answers exists, anything else taken or person_exists, and nothing is changed.';

revoke execute on function app_set_up_cloud_tenant(varchar, varchar, varchar, varchar) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'work_app') then
    grant execute on function app_set_up_cloud_tenant(varchar, varchar, varchar, varchar) to work_app;
  end if;
end $$;
