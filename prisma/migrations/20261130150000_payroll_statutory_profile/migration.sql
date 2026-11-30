-- An employee's statutory profile: the facts a country pack reads to work out what is withheld.
--
-- For Jordan that is the income tax residency and family exemption, the social security category
-- and the reported insurable wage. Until now the pack fell back to one default for everyone, which is
-- right for most people and wrong for anyone with dependants, a disability or a public-sector
-- category. This table is where a payroll administrator records the difference.
--
-- One row per recorded version, never updated and never deleted. A run snapshots the version it
-- used, so a finalized payslip stays explainable after the profile changes. The unique index on
-- (tenant, employment, country, version) is what turns two concurrent writers who read the same
-- version into one new version and one refusal.
--
-- The document is JSON checked by the country's own validator before it is stored. The employment
-- is referenced without a foreign key, like every other payroll table: the drift ratchet (MW-008)
-- may only shrink, and employments are never hard-deleted.

create table payroll_statutory_profile (
  id              uuid primary key default app_uuid_v7(),
  tenant_id       uuid           not null,
  employment_id   uuid           not null,
  country_code    char(2)        not null,
  profile_version integer        not null,
  profile         jsonb          not null,
  recorded_at     timestamptz(6) not null,
  recorded_by     varchar(255)   not null,
  created_at      timestamptz(6) not null,
  created_by      varchar(255)   not null,
  updated_at      timestamptz(6) not null,
  updated_by      varchar(255)   not null,
  -- Present because every table carries them. Unusable here: a soft delete is an update, and the
  -- trigger below refuses every update.
  deleted_at      timestamptz(6),
  deleted_by      varchar(255),
  version         integer        not null,

  constraint payroll_statutory_profile_country check (country_code ~ '^[A-Z]{2}$'),
  constraint payroll_statutory_profile_version_positive check (profile_version > 0),
  constraint payroll_statutory_profile_document check (jsonb_typeof(profile) = 'object'),
  constraint payroll_statutory_profile_recorder_present check (btrim(recorded_by) <> '')
);

create unique index payroll_statutory_profile_version_idx
  on payroll_statutory_profile (tenant_id, employment_id, country_code, profile_version);

-- A recorded version is what a run was calculated from. It is never edited and never removed.
create or replace function app_payroll_statutory_profile_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'payroll_statutory_profile_immutable'
    using errcode = 'restrict_violation',
          detail = format('payroll_statutory_profile %s is immutable', old.id),
          hint = 'Record a new version instead.';
end; $$;

create trigger payroll_statutory_profile_no_mutation
  before update or delete on payroll_statutory_profile
  for each row execute function app_payroll_statutory_profile_immutable();

call app_protect_table('payroll_statutory_profile');

-- The versions a run consumed, written into its immutable snapshot. Null on every snapshot taken
-- before this migration and on every employment with nothing recorded.
alter table payroll_input_snapshot add column statutory_facts jsonb;
