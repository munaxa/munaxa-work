-- Which Work tenant a Platform organisation is bound to, for the one request that has a verified
-- principal and no membership yet: accepting an invitation (walkthrough C-1, ADR-0082).
--
-- The invited person is not a member of anything, so the membership directory resolves no tenant
-- and every tenant-scoped route refuses them; until now invitation acceptance could not be reached
-- by the only people it exists for. The tenant is not taken from the request: it is the tenant
-- bound to the organisation the person's token was issued for (ADR-0080), which a caller cannot
-- choose. Identifiers only, one row at most, exactly as `app_bound_memberships_of` answers.

create or replace function app_bound_tenant_of(
  p_platform_issuer    varchar,
  p_platform_tenant_id varchar
)
  returns uuid
  language sql
  stable
  security definer
  set search_path = public
as $$
  select b.tenant_id
    from tenant_platform_binding b
   where b.platform_issuer = p_platform_issuer
     and b.platform_tenant_id = p_platform_tenant_id
     and b.deleted_at is null
   limit 1
$$;

-- Owned by the NOLOGIN resolver, like the other resolution functions (ADR-0077): it runs subject to
-- FORCE ROW LEVEL SECURITY and sees bindings only through the resolver's own select policy.
do $$ begin
  if (select r.rolname
        from pg_proc p join pg_roles r on r.oid = p.proowner
       where p.proname = 'app_bound_tenant_of') <> 'work_membership_resolver' then

    execute $comment$comment on function app_bound_tenant_of(varchar, varchar) is
      'The Work tenant bound to one Platform organisation (ADR-0080), for invitation acceptance '
      'before any membership exists (ADR-0082). Owned by work_membership_resolver (ADR-0077). '
      'Returns an identifier, never data.'$comment$;

    execute 'grant create on schema public to work_membership_resolver';
    execute 'alter function app_bound_tenant_of(varchar, varchar) owner to work_membership_resolver';
    execute 'revoke create on schema public from work_membership_resolver';
  end if;
end $$;
