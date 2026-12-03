-- A person's profile picture (owner request, 3 Dec 2026). People keeps the picture itself, as
-- Leave keeps a sick note (ADR-0086), because a deployment may run with no document storage.
-- JPEG or PNG, at most 1 MB, checked by its first bytes before it is stored. One row per person:
-- a new picture replaces the old one in place, and the person's `photo_document_id` names it as
-- `people-photo.<id>`.
--
-- Under the standard tenant policy like every People table (ADR-0030).

create table person_photo (
  id          uuid primary key default app_uuid_v7(),
  tenant_id   uuid not null,
  person_id   uuid not null,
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
  constraint person_photo_type_check
    check (media_type in ('image/jpeg', 'image/png')),
  constraint person_photo_size_check
    check (size_bytes > 0 and size_bytes <= 1048576 and octet_length(content) = size_bytes)
);

create unique index person_photo_tenant_person_key on person_photo (tenant_id, person_id);

call app_protect_table('person_photo');

comment on table person_photo is
  'Profile pictures, one per person. Read only after People allowed the reader the person.';
