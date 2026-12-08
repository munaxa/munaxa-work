# ADR-0096 — Payroll keeps each employee's IBAN and writes the bank transfer list

**Status** Accepted by implementation (owner decision of 8 Dec 2026)
**Date** 2026-12-08
**Author** Munaxa Work engineering
**Approval** Owner, 8 Dec 2026: "Start building them all, when not sure don't invent but make a deep
research and check twice". That covers item A5 of the payroll gap audit (munaxa-platform#382), which
said the transfer file needs bank account numbers stored in Work. Independent security review
before merge.
**Amends** ADR-0067 in one place: `payee_account_ref` now carries the employee's IBAN.

## Context

Salaries in Jordan are paid by bank transfer, and a company uploads one list to its bank each month.
ADR-0067 kept every bank detail out of Payroll while no bank domain existed, so the payment
instructions a finalized run writes had nowhere to send the money. The audit listed this as A5.

Checked on 8 Dec 2026, each from two sources:

- **Jordan IBAN**: 30 characters, `JO` + 2 check digits + 4-letter bank code + 4-digit branch +
  18-character account (Wise's and XE's Jordan IBAN pages, same example
  `JO94CBJO0010000000000131000302`). Check digits by ISO 13616 / ISO 7064 MOD 97-10.
- **Purpose code**: the Central Bank of Jordan's payment purpose list gives `0203` for private sector
  staff salaries (the CBJ's own list, and Nordea's copy of it).
- **Bank upload formats**: each bank has its own. Capital Bank's bulk upload, for example, asks for
  debit account, currencies, value date, amount, beneficiary name, IBAN, SWIFT code, details and a
  Jordan purpose code. No national format exists to follow, so none is imitated.

## Decision

1. Payroll keeps an employee's bank account in `payroll_bank_account`: IBAN, account holder's name
   and an optional bank name. Every save is a new version; a trigger refuses any update or delete, so
   who changed an account and when stays on record. The IBAN is checked in the application and by
   check constraints (ISO shape, Jordan's exact shape).
2. Recording and reading an account needs `payroll.manage`, so it sits behind the salary-viewer rule
   (ADR-0088) like the rest of Payroll.
3. Finalizing a run writes each employee's current IBAN and holder name onto their payment
   instruction (`payee_account_ref`, new `payee_account_holder`), in the finalize transaction. The
   run's transfer list then never changes, whatever is edited later.
4. The payment instructions say whether each IBAN is `first`, `same` or `changed` against the same
   employee's last paid run. The **Bank transfer list** report (Excel, `payroll.payment`, the
   approver's side) has a Transfers sheet with the columns banks ask for and purpose code 0203 for
   dinar payments, and a To check sheet for changed and missing accounts. The person who records
   accounts is not the person who releases payment.
5. Nothing executes a transfer: no bank API, no credential, no `executed` state.
6. The holder and bank names refuse control, format and bidi characters (`\p{Cc}`, `\p{Cf}`) and a
   leading `=`, `+`, `-` or `@`, in the application and, for the usual bidi and zero-width
   characters, by check constraints: they are compared by eye and pasted into a bank's spreadsheet
   (security review of work#133, L-1).
7. Finalize also copies who recorded the account and when (`payee_account_recorded_by`,
   `payee_account_recorded_at`), and the To check sheet shows them: the approver cannot read the
   account history, so a changed account names whose change it was (security review, L-2).

## Consequences

- A changed IBAN, the classic payroll fraud, is shown to the approver before the money goes.
- Someone with no account recorded is left out of the Transfers sheet and listed under To check.
- An IBAN is personal data that Payroll now holds; it is not shown to anybody without the salary
  role and a payroll permission, and it is never on a payslip.

## Alternatives considered

- **A bank-specific upload file** (Arab Bank, Housing Bank, Capital Bank...): refused for now; each
  format would be invented without that bank's current specification. The columns can be copied in.
- **Employees enter their own IBAN**: refused; an account change by the employee's own login is the
  path an attacker with a stolen password would take. HR records it.
