-- The family and civil facts a company in Jordan asks for at hiring (owner, 22 Dec 2026: "I should
-- be able to modify all required hiring information, like married or not, how many children"):
-- the mother's name, the spouse's name, the children (name and date of birth) and military service.
-- Corrections on the person like the date of birth, sensitive like it, and empty for every existing
-- person. The national number, social security number, passport and permits stay identifiers.
alter table person
  add column mother_name varchar(255),
  add column spouse_name varchar(255),
  add column children jsonb,
  add column military_service_code varchar(64);

alter table person
  add constraint person_children_is_list
  check (children is null or (jsonb_typeof(children) = 'array' and jsonb_array_length(children) between 1 and 20));
