'use server';

import { checkedIban, payeeNameProblem } from '@work/payroll/contracts';

import { apiSend } from '../shell/api-write';
import { backOf, optionalNumber, optionalText, text } from '../shell/form-data';
import { finish, refuse } from '../shell/form-result';

import { bankAccountPath } from './bank-account';

/**
 * Saving an employee's bank account (ADR-0096). The IBAN is checked here first, with the module's
 * own check, so a typing mistake is named on the page; every save is a new version, and the version
 * read is sent back so a save over somebody else's is refused.
 */
type Checked =
  | { readonly ok: true; readonly body: Record<string, unknown> }
  | { readonly ok: false; readonly key: string };

/** The bank's own account number: letters, digits, spaces, dots, slashes and dashes (Payroll's rule). */
const ACCOUNT_NUMBER = /^[A-Za-z0-9][A-Za-z0-9 ./-]{0,39}$/u;

/** The bank name, branch and account number that were filled in, trimmed. */
const filledIn = (form: FormData): Record<string, string> => {
  const fields: Record<string, string> = {};
  for (const name of ['bankName', 'branchName', 'accountNumber']) {
    const value = optionalText(form, name)?.trim() ?? '';
    if (value !== '') fields[name] = value;
  }
  return fields;
};

/** Those fields, and the first problem among them. */
const optionalFields = (
  form: FormData,
): { readonly fields: Record<string, string>; readonly problem?: string } => {
  const fields = filledIn(form);
  const problem =
    payeeNameProblem(fields['bankName'] ?? '') ??
    payeeNameProblem(fields['branchName'] ?? '') ??
    (ACCOUNT_NUMBER.test(fields['accountNumber'] ?? '0') ? undefined : 'accountNumber');
  return problem === undefined ? { fields } : { fields, problem };
};

/** The form's fields as the API takes them, or the message key of the first problem. */
const checkedForm = (form: FormData): Checked => {
  const iban = checkedIban(text(form, 'iban'));
  if (!iban.ok) return { ok: false, key: `admin.bankAccount.invalid.${iban.problem}` };
  const holder = text(form, 'accountHolder').trim();
  if (holder === '') return { ok: false, key: 'admin.bankAccount.invalid.accountHolder' };
  const extra = optionalFields(form);
  const problem = payeeNameProblem(holder) ?? extra.problem;
  if (problem !== undefined) return { ok: false, key: `admin.bankAccount.invalid.${problem}` };
  const expectedVersion = optionalNumber(form, 'expectedVersion');
  return {
    ok: true,
    body: {
      iban: iban.iban,
      accountHolder: holder,
      ...extra.fields,
      ...(expectedVersion === undefined ? {} : { expectedVersion }),
    },
  };
};

export const saveBankAccount = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const checked = checkedForm(form);
  if (!checked.ok) return refuse(back, checked.key);
  return finish(
    await apiSend('PUT', bankAccountPath(text(form, 'employmentId')), checked.body),
    back,
    'admin.result.bankAccountSaved',
  );
};
