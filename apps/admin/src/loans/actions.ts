'use server';

import { apiSend } from '../shell/api-write';
import { backOf, optionalNumber, optionalText, text } from '../shell/form-data';
import { finish } from '../shell/form-result';

/** Records a loan or advance; payroll then deducts its instalments (owner, 8 Dec 2026). */
export const recordLoan = async (form: FormData): Promise<void> => {
  const language = optionalText(form, 'lang') ?? 'en';
  const note = optionalText(form, 'note');
  const recorded = await apiSend<{ readonly loanId?: string }>('POST', '/loans', {
    employmentId: text(form, 'employmentId'),
    kind: text(form, 'kind'),
    currencyCode: text(form, 'currencyCode').toUpperCase(),
    amount: text(form, 'amount'),
    instalmentCount: optionalNumber(form, 'instalmentCount') ?? 0,
    firstPeriod: text(form, 'firstPeriod'),
    ...(note === undefined ? {} : { note }),
  });
  const id = recorded.kind === 'ok' ? recorded.value?.loanId : undefined;
  const next = id === undefined ? undefined : `/loans/${encodeURIComponent(id)}?lang=${language}`;
  return finish(recorded, backOf(form), 'admin.result.loanRecorded', next);
};

/** Cancels a loan recorded by mistake; the Loans module refuses once anything was repaid. */
export const cancelLoan = async (form: FormData): Promise<void> => {
  const loanId = text(form, 'loanId');
  return finish(
    await apiSend('POST', `/loans/${encodeURIComponent(loanId)}/cancel`, {
      reason: text(form, 'reason'),
      expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
    }),
    backOf(form),
    'admin.result.loanCancelled',
  );
};
