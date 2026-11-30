-- A durable ledger of government identifier disclosures (M-8, MW-026).
--
-- Until now, "somebody was shown this person's national ID number" went only to the application
-- log. An HR investigation asks exactly that question, and a log line is neither queryable by the
-- company nor kept under the company's isolation. This table is the record: written in the same
-- transaction as the read that disclosed the value, so a disclosure that was shown is a disclosure
-- that was recorded.
--
-- The person is referenced without a foreign key on purpose: the schema file models no relation
-- here, and the drift ratchet (MW-008) may only shrink. Persons are never hard-deleted.
--
-- It holds the kind of identifier and the person, never the value. A ledger that held the numbers
-- would be a second copy of the thing it exists to protect.

create table identifier_disclosure (
  id              uuid primary key default app_uuid_v7(),
  tenant_id       uuid           not null,
  person_id       uuid           not null,
  identifier_type varchar(64)    not null,
  actor           varchar(255)   not null,
  disclosed_at    timestamptz(6) not null,
  created_at      timestamptz(6) not null,
  created_by      varchar(255)   not null,
  updated_at      timestamptz(6) not null,
  updated_by      varchar(255)   not null,
  -- Present because every table carries them. Unusable here: a soft delete is an update, and the
  -- trigger below refuses every update.
  deleted_at      timestamptz(6),
  deleted_by      varchar(255),
  version         integer        not null,

  constraint identifier_disclosure_type_present check (btrim(identifier_type) <> ''),
  constraint identifier_disclosure_actor_present check (btrim(actor) <> '')
);

create index identifier_disclosure_recent_idx
  on identifier_disclosure (tenant_id, disclosed_at desc);
create index identifier_disclosure_person_idx
  on identifier_disclosure (tenant_id, person_id, disclosed_at desc);
create index identifier_disclosure_actor_idx
  on identifier_disclosure (tenant_id, actor, disclosed_at desc);

-- A disclosure record is evidence. It is never edited and never removed.
create or replace function app_identifier_disclosure_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'identifier_disclosure_immutable'
    using errcode = 'restrict_violation',
          detail = format('identifier_disclosure %s is immutable', old.id),
          hint = 'A disclosure trail that can be rewritten is not a disclosure trail.';
end; $$;

create trigger identifier_disclosure_no_mutation
  before update or delete on identifier_disclosure
  for each row execute function app_identifier_disclosure_immutable();

call app_protect_table('identifier_disclosure');
