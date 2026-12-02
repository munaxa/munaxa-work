-- A document attached to a leave request (owner ask, 2 Dec 2026; ADR-0086), most often a sick
-- note. Leave keeps the file: PDF, JPEG or PNG, at most 5 MB, checked by its first bytes before it
-- is stored. It is uploaded unlinked by one person for one job, then claimed once by the request
-- that person raises for that job; `leave_request_id` stays null until then.
--
-- Under the standard tenant policy like every Leave table (ADR-0030).

create table leave_request_attachment (
  id               uuid primary key default app_uuid_v7(),
  tenant_id        uuid not null,
  employment_id    uuid not null,
  uploaded_by      varchar(255) not null,
  leave_request_id uuid,
  file_name        varchar(128) not null,
  media_type       varchar(32) not null,
  size_bytes       integer not null,
  sha256           char(64) not null,
  content          bytea not null,
  created_at       timestamptz(6) not null,
  created_by       varchar(255) not null,
  updated_at       timestamptz(6) not null,
  updated_by       varchar(255) not null,
  deleted_at       timestamptz(6),
  deleted_by       varchar(255),
  version          integer not null,
  constraint leave_request_attachment_request_fk
    foreign key (leave_request_id) references leave_request (id),
  constraint leave_request_attachment_type_check
    check (media_type in ('application/pdf', 'image/jpeg', 'image/png')),
  constraint leave_request_attachment_size_check
    check (size_bytes > 0 and size_bytes <= 5242880 and octet_length(content) = size_bytes)
);

create index leave_request_attachment_request_idx
  on leave_request_attachment (tenant_id, leave_request_id)
  where deleted_at is null;

call app_protect_table('leave_request_attachment');

comment on table leave_request_attachment is
  'Documents attached to leave requests (ADR-0086). Often health information: read only after Leave allowed the reader the request, and served only as a download.';
