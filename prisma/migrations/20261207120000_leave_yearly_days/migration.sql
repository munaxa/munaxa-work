-- Yearly leave days (owner asks, 7 Dec 2026): "from 0-5 years 14, after 5 years 21 days, some of
-- them after 3 years 18 days leave, make the HR manager define the rule with ability to adjust
-- individual employee".
--
-- service_bands: on a leave policy, [{ "fromYears": 0, "minutes": 6720 }, ...], sorted, the first
-- from 0 years. Used by the accrual run when the policy's accrual method is service_band.
alter table leave_policy add column service_bands jsonb;

-- One person's own yearly days for one leave type, set by HR with a note; used instead of the
-- bands when the year's days are given. One open row per person and type; changing it closes the
-- old row and adds a new one, and a closed row stays (soft-deleted) as the record of who set what.
create table leave_personal_days (
  id               uuid primary key default app_uuid_v7(),
  tenant_id        uuid not null,
  employment_id    uuid not null,
  leave_type_id    uuid not null,
  minutes_per_year integer not null,
  note             varchar(512) not null,
  created_at       timestamptz(6) not null,
  created_by       varchar(255) not null,
  updated_at       timestamptz(6) not null,
  updated_by       varchar(255) not null,
  deleted_at       timestamptz(6),
  deleted_by       varchar(255),
  version          integer not null,
  constraint leave_personal_days_employment_fk foreign key (employment_id) references employment (id),
  constraint leave_personal_days_type_fk foreign key (leave_type_id) references leave_type (id),
  constraint leave_personal_days_minutes_check check (minutes_per_year between 0 and 527040),
  constraint leave_personal_days_note_check check (length(trim(note)) > 0)
);

create unique index leave_personal_days_open_key
  on leave_personal_days (tenant_id, employment_id, leave_type_id)
  where deleted_at is null;

call app_protect_table('leave_personal_days');

comment on table leave_personal_days is
  'One person''s own yearly days of a leave type, set by HR; used instead of the service bands.';
