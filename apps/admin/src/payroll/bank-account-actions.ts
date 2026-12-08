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
export const saveBankAccount = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const iban = checkedIban(text(form, 'iban'));
  if (!iban.ok) return refuse(back, `admin.bankAccount.invalid.${iban.problem}`);
  const holder = text(form, 'accountHolder').trim();
  if (holder === '') return refuse(back, 'admin.bankAccount.invalid.accountHolder');
  const bankName = optionalText(form, 'bankName')?.trim();
  const nameProblem = payeeNameProblem(holder) ?? payeeNameProblem(bankName ?? '');
  if (nameProblem !== undefined) return refuse(back, `admin.bankAccount.invalid.${nameProblem}`);
  const expectedVersion = optionalNumber(form, 'expectedVersion');
  return finish(
    await apiSend('PUT', bankAccountPath(text(form, 'employmentId')), {
      iban: iban.iban,
      accountHolder: holder,
      ...(bankName === undefined || bankName === '' ? {} : { bankName }),
      ...(expectedVersion === undefined ? {} : { expectedVersion }),
    }),
    back,
    'admin.result.bankAccountSaved',
  );
};
