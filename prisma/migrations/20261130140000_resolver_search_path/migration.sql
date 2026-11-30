-- Work security review 02, S2-3: the membership resolution functions could be steered by a
-- temporary table.
--
-- `set search_path = public` leaves `pg_temp` implicit, and an implicit `pg_temp` is searched
-- *first*: any role with TEMP on the database could create `pg_temp.tenant_platform_binding` and
-- make `app_bound_tenant_of` answer a tenant of its choosing (demonstrated by the review as the
-- runtime role). Each resolver is recreated here with `pg_temp` named last and every table
-- schema-qualified, so neither the search path nor a same-named object elsewhere decides what it
-- reads.
--
-- EXECUTE: the two bound functions are what a request trusts to choose its tenant, so they are no
-- longer PUBLIC. The runtime role `work_app` and the migration role (which runs
-- `scripts/bootstrap-tenant.mjs`, deploy/aws/README.md) keep it. `app_memberships_of`, the unbound
-- lookup the operator bootstrap uses, keeps its default EXECUTE (ADR-0033) and gets the same path.
--
-- The functions stay owned by `work_membership_resolver` (ADR-0077): they are replaced as that role
-- (the migration role holds SET on it, never INHERIT), which needs CREATE on the schema for the
-- moment of the replacement only, exactly as the ownership transfers did.

grant create on schema public to work_membership_resolver;

do $$
declare
  v_migrator text := current_user;
begin
  execute 'set role work_membership_resolver';

  create or replace function app_memberships_of(p_platform_user_id varchar)
    returns table (
      tenant_id         uuid,
      membership_id     uuid,
      workforce_user_id uuid,
      platform_user_id  varchar,
      status            varchar
    )
    language sql
    stable
    security definer
    set search_path = pg_catalog, public, pg_temp
  as $body$
    select m.tenant_id, m.id, u.id, u.platform_user_id, m.status
      from public.tenant_membership m
      join public.workforce_user u on u.id = m.workforce_user_id
     where u.platform_user_id = p_platform_user_id
       and u.status = 'active'
       and m.status = 'active'
       and u.deleted_at is null
       and m.deleted_at is null
     order by m.id
  $body$;

  create or replace function app_bound_memberships_of(
    p_platform_user_id   varchar,
    p_platform_issuer    varchar,
    p_platform_tenant_id varchar
  )
    returns table (
      tenant_id         uuid,
      membership_id     uuid,
      workforce_user_id uuid,
      platform_user_id  varchar,
      status            varchar
    )
    language sql
    stable
    security definer
    set search_path = pg_catalog, public, pg_temp
  as $body$
    select m.tenant_id, m.id, u.id, u.platform_user_id, m.status
      from public.tenant_membership m
      join public.workforce_user u on u.id = m.workforce_user_id
      join public.tenant_platform_binding b on b.tenant_id = m.tenant_id
     where u.platform_user_id = p_platform_user_id
       and b.platform_issuer = p_platform_issuer
       and b.platform_tenant_id = p_platform_tenant_id
       and u.status = 'active'
       and m.status = 'active'
       and u.deleted_at is null
       and m.deleted_at is null
       and b.deleted_at is null
     order by m.id
  $body$;

  create or replace function app_bound_tenant_of(
    p_platform_issuer    varchar,
    p_platform_tenant_id varchar
  )
    returns uuid
    language sql
    stable
    security definer
    set search_path = pg_catalog, public, pg_temp
  as $body$
    select b.tenant_id
      from public.tenant_platform_binding b
     where b.platform_issuer = p_platform_issuer
       and b.platform_tenant_id = p_platform_tenant_id
       and b.deleted_at is null
     limit 1
  $body$;

  revoke execute on function app_bound_memberships_of(varchar, varchar, varchar) from public;
  revoke execute on function app_bound_tenant_of(varchar, varchar) from public;
  if exists (select 1 from pg_roles where rolname = 'work_app') then
    grant execute on function app_bound_memberships_of(varchar, varchar, varchar) to work_app;
    grant execute on function app_bound_tenant_of(varchar, varchar) to work_app;
  end if;
  execute format(
    'grant execute on function app_bound_memberships_of(varchar, varchar, varchar) to %I',
    v_migrator);
  execute format('grant execute on function app_bound_tenant_of(varchar, varchar) to %I', v_migrator);

  execute 'reset role';
end $$;

revoke create on schema public from work_membership_resolver;
