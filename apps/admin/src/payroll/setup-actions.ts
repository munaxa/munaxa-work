'use server';

import { apiSend } from '../shell/api-write';
import { backOf, bilingual, text } from '../shell/form-data';
import { finish, refuse } from '../shell/form-result';
import { exponentOf, isCurrencyCode } from './currency';
import { codeFrom, monthBounds } from './setup-values';

/**
 * Payroll setup for a new company (new-customer walkthrough E16, 2 Dec 2026): a payroll group and
 * its monthly periods. Before these, nothing in the app could create either, so no payroll could be
 * calculated. Payroll's own commands behind `payroll.manage`; Payroll refuses a duplicate code, an
 * overlapping period and an unknown legal entity whatever this screen sends.
 */

export const defineGroup = async (form: FormData): Promise<void> => {
  const currencyCode = text(form, 'currencyCode');
  if (!isCurrencyCode(currencyCode)) return refuse(backOf(form), 'admin.paySetup.currencyInvalid');
  const name = bilingual(form, 'name');
  return finish(
    await apiSend('POST', '/payroll/groups', {
      legalEntityId: text(form, 'legalEntityId'),
      code: codeFrom(name.en),
      name,
      payFrequency: 'monthly',
      permittedCurrencies: [{ code: currencyCode, exponent: exponentOf(currencyCode) }],
      prorationBasis: 'calendar_days',
      roundingMode: 'half-up',
      paysSuspended: false,
      expenseAccount: 'payroll-expense',
      deductionAccount: 'payroll-deductions',
      payableAccount: 'payroll-payable',
      paymentMethodCode: 'bank-transfer',
    }),
    backOf(form),
    'admin.result.payrollGroupDefined',
  );
};

interface PeriodOpened {
  readonly payrollPeriodId?: string;
  readonly version?: number;
}

/** Opens one month of a group for calculation; paid on its last day. */
export const openPeriod = async (form: FormData): Promise<void> => {
  const month = text(form, 'month');
  // A month created earlier and left in draft is opened rather than created twice.
  const draft = /^draft:([0-9a-f-]{36}):(\d{1,9})$/.exec(month);
  if (draft !== null) {
    return finish(
      await apiSend('POST', `/payroll/periods/${draft[1] ?? ''}/status`, {
        status: 'open',
        expectedVersion: Number(draft[2]),
      }),
      backOf(form),
      'admin.result.payrollPeriodOpened',
    );
  }
  const bounds = monthBounds(month);
  if (bounds === undefined) return refuse(backOf(form), 'admin.payrollPeriod.monthInvalid');
  const opened = await apiSend<PeriodOpened>('POST', '/payroll/periods', {
    payrollGroupId: text(form, 'payrollGroupId'),
    code: month,
    periodStart: bounds.start,
    periodEnd: bounds.end,
    paymentDate: bounds.end,
  });
  const periodId = opened.kind === 'ok' ? opened.value?.payrollPeriodId : undefined;
  if (periodId === undefined)
    return finish(opened, backOf(form), 'admin.result.payrollPeriodOpened');
  return finish(
    await apiSend('POST', `/payroll/periods/${encodeURIComponent(periodId)}/status`, {
      status: 'open',
      expectedVersion: opened.kind === 'ok' ? (opened.value?.version ?? 1) : 1,
    }),
    backOf(form),
    'admin.result.payrollPeriodOpened',
  );
};
