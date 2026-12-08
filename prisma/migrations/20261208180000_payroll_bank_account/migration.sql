-- Employees' bank accounts for salary transfers, and the bank transfer list (ADR-0096; owner,
-- 8 Dec 2026: "Start building them all"). Payroll keeps the IBAN, the account holder's name and,
-- optionally, the bank's name. Every change is a new version: a row is never edited or removed, so
-- who changed an account and when stays on record, and whoever releases the payment sees it.
--
-- Checked here as well as in the application: the ISO 13616 shape, and Jordan's 30 characters
-- (JO + 2 check digits + 4-letter bank + 4-digit branch + 18-character account).

create table payroll_bank_account (
  id              uuid primary key default app_uuid_v7(),
  tenant_id       uuid           not null,
  employment_id   uuid           not null,
  account_version integer        not null,
  iban            varchar(34)    not null,
  account_holder  varchar(140)   not null,
  bank_name       varchar(140),
  recorded_at     timestamptz(6) not null,
  recorded_by     varchar(255)   not null,
  created_at      timestamptz(6) not null,
  created_by      varchar(255)   not null,
  updated_at      timestamptz(6) not null,
  updated_by      varchar(255)   not null,
  -- Present because every table carries them. Unusable here: the trigger refuses every update.
  deleted_at      timestamptz(6),
  deleted_by      varchar(255),
  version         integer        not null,

  constraint payroll_bank_account_version_positive check (account_version > 0),
  constraint payroll_bank_account_iban_shape check (iban ~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$'),
  constraint payroll_bank_account_iban_jordan
    check (left(iban, 2) <> 'JO' or iban ~ '^JO[0-9]{2}[A-Z]{4}[0-9]{4}[A-Z0-9]{18}$'),
  constraint payroll_bank_account_holder_present check (btrim(account_holder) <> ''),
  constraint payroll_bank_account_bank_present check (bank_name is null or btrim(bank_name) <> ''),
  constraint payroll_bank_account_recorder_present check (btrim(recorded_by) <> ''),
  -- Security review of work#133, L-1: the names are compared by eye and copied into a bank's
  -- spreadsheet, so no control, bidi or zero-width character and no leading = + - @ (the app also
  -- refuses every other \p{Cf}).
  constraint payroll_bank_account_names_plain check (
    account_holder !~ '[\u0001-\u001F\u007F-\u009F\u00AD\u061C\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]'
    and (bank_name is null
         or bank_name !~ '[\u0001-\u001F\u007F-\u009F\u00AD\u061C\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]')),
  constraint payroll_bank_account_names_no_formula check (
    left(btrim(account_holder), 1) not in ('=', '+', '-', '@')
    and (bank_name is null or left(btrim(bank_name), 1) not in ('=', '+', '-', '@')))
);

create unique index payroll_bank_account_version_idx
  on payroll_bank_account (tenant_id, employment_id, account_version);

create or replace function app_payroll_bank_account_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'payroll_bank_account_immutable'
    using errcode = 'restrict_violation',
          detail = format('payroll_bank_account %s is immutable', old.id),
          hint = 'Record a new version instead.';
end; $$;

create trigger payroll_bank_account_no_mutation
  before update or delete on payroll_bank_account
  for each row execute function app_payroll_bank_account_immutable();

call app_protect_table('payroll_bank_account');

comment on table payroll_bank_account is
  'Employees'' bank accounts (IBAN) for salary transfers; one row per version, never changed.';

-- The account holder's name beside the IBAN a finalized run wrote into `payee_account_ref`. Null on
-- every instruction finalized before this migration and for anybody with no account recorded.
alter table payroll_payment_instruction add column payee_account_holder varchar(140);

-- Who recorded that account and when (security review of work#133, L-2), so whoever releases the
-- payment, who cannot read the account history, sees whose change a changed account was.
alter table payroll_payment_instruction add column payee_account_recorded_by varchar(255);
alter table payroll_payment_instruction add column payee_account_recorded_at timestamptz(6);
