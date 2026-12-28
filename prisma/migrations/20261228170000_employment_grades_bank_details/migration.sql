-- Staff grades (owner, 28 Dec 2026: "In work i want to add staff grade like A, B, C"; picked "Grade
-- list, label only"). Each company keeps its own list; an employment carries its grade in the
-- `employment_class_code` it already had, as the grade's `code`. A label only: a grade does not
-- price a salary and does not decide leave. Retired grades stay on the people who have them.
create table employment_grade (
  id          uuid primary key default app_uuid_v7(),
  tenant_id   uuid           not null,
  code        varchar(64)    not null,
  name        jsonb          not null,
  ordinal     integer        not null,
  status      varchar(16)    not null,
  created_at  timestamptz(6) not null,
  created_by  varchar(255)   not null,
  updated_at  timestamptz(6) not null,
  updated_by  varchar(255)   not null,
  deleted_at  timestamptz(6),
  deleted_by  varchar(255),
  version     integer        not null,
  constraint employment_grade_status_check check (status in ('active', 'retired')),
  constraint employment_grade_code_shape check (code ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$'),
  constraint employment_grade_name_bilingual_check
    check (name ? 'en' and name ? 'ar'
           and btrim(name ->> 'en') <> '' and btrim(name ->> 'ar') <> ''
           and char_length(name ->> 'en') <= 64 and char_length(name ->> 'ar') <= 64)
);

create unique index employment_grade_code_key
  on employment_grade (tenant_id, lower(code)) where deleted_at is null;
create index employment_grade_tenant_ordinal_idx on employment_grade (tenant_id, ordinal);

-- The people list filters on the grade.
create index employment_class_code_idx
  on employment (tenant_id, employment_class_code) where deleted_at is null;

call app_protect_table('employment_grade');

comment on table employment_grade is
  'A company''s own staff grades (A, B, C). A label on an employment; not personal data.';

-- The bank account's branch and account number (owner, 28 Dec 2026), beside the IBAN, holder and
-- bank name Payroll already keeps. Optional, plain text, under the same checks as the bank name:
-- the employee reads them in the Work app and they are copied into a bank's spreadsheet.
alter table payroll_bank_account
  add column branch_name    varchar(140),
  add column account_number varchar(40);

alter table payroll_bank_account
  add constraint payroll_bank_account_branch_present
    check (branch_name is null or btrim(branch_name) <> ''),
  add constraint payroll_bank_account_number_shape
    check (account_number is null or account_number ~ '^[A-Za-z0-9][A-Za-z0-9 ./-]{0,39}$'),
  add constraint payroll_bank_account_branch_plain check (
    branch_name is null
    or (branch_name !~ '[\u0001-\u001F\u007F-\u009F\u00AD\u061C\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]'
        and left(btrim(branch_name), 1) not in ('=', '+', '-', '@')));
