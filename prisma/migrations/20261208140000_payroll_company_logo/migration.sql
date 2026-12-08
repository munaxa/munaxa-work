-- The company logo printed at the top of every payslip (owner, 8 Dec 2026: "a formal design with
-- company logo"). One per tenant, replaced in place; PNG or JPEG, at most 512 KB, checked by its
-- first bytes before it is stored. Payroll keeps the picture itself, as People keeps a profile
-- picture: a deployment may have no document storage.

create table payroll_company_logo (
  id          uuid primary key default app_uuid_v7(),
  tenant_id   uuid not null,
  media_type  varchar(32) not null,
  size_bytes  integer not null,
  sha256      char(64) not null,
  content     bytea not null,
  created_at  timestamptz(6) not null,
  created_by  varchar(255) not null,
  updated_at  timestamptz(6) not null,
  updated_by  varchar(255) not null,
  deleted_at  timestamptz(6),
  deleted_by  varchar(255),
  version     integer not null,
  constraint payroll_company_logo_type_check
    check (media_type in ('image/jpeg', 'image/png')),
  constraint payroll_company_logo_size_check
    check (size_bytes > 0 and size_bytes <= 524288 and octet_length(content) = size_bytes)
);

create unique index payroll_company_logo_tenant_key on payroll_company_logo (tenant_id);

call app_protect_table('payroll_company_logo');

comment on table payroll_company_logo is
  'The company logo on payslips, one per tenant. Not personal data.';
