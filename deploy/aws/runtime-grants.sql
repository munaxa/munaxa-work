-- The runtime role's standing grant (docs/DEVELOPMENT.md, ADR-0079), applied by the migrate job on
-- the shared AWS stack after `prisma migrate deploy`, as the owner role that ran the migrations.
--
-- work_app gets data access and nothing else: no DDL, no ownership, no BYPASSRLS (it is created
-- NOBYPASSRLS by the stack's db-admin task), so every tenant table's row-level security policies
-- apply to it. The default privileges cover tables a later migration creates before this file is
-- applied again.
GRANT USAGE ON SCHEMA public TO work_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO work_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO work_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO work_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO work_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO work_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO work_app;
-- Prisma's own bookkeeping is the owner's alone.
REVOKE ALL ON TABLE _prisma_migrations FROM work_app;
-- The tenant-to-organisation binding decides whose grants apply in a tenant (ADR-0080). The runtime
-- may read it under row-level security, and may never write it: re-binding a tenant to another
-- organisation is an owner action (scripts/bootstrap-tenant.mjs), not something a request can do.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE tenant_platform_binding FROM work_app;
-- Deleting a cancelled customer's data (20 Dec 2026): the runtime never writes the closure record,
-- and never closes or purges a tenant. Only the deletion task does, as the owner role (review M-2).
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE tenant_closure FROM work_app;
REVOKE EXECUTE ON FUNCTION app_close_tenant(uuid, varchar) FROM work_app;
REVOKE EXECUTE ON FUNCTION app_purge_tenant(uuid) FROM work_app;
-- The purge's count of a person's other companies is the purge's alone (a warning where this file
-- runs as the owner role, which may not change it; a revocation where it runs as a superuser).
REVOKE EXECUTE ON FUNCTION app_memberships_elsewhere(uuid, uuid) FROM work_app;
