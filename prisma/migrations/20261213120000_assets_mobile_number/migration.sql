-- An asset may be a SIM card (owner, 13 Dec 2026): a kind of asset says whether its items carry a
-- mobile number, and an item of that kind records it. Digits with an optional leading `+`, 7 to 15
-- digits (E.164). Every existing kind has none and every existing item records none.
alter table asset_category
  add column has_mobile_number boolean not null default false;

alter table asset
  add column mobile_number varchar(16);

alter table asset
  add constraint asset_mobile_number_shape_check
  check (mobile_number is null or mobile_number ~ '^\+?[0-9]{7,15}$');

