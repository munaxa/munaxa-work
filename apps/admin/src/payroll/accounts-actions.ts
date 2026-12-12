'use server';

import { apiSend } from '../shell/api-write';
import { backOf, optionalNumber, segment, text } from '../shell/form-data';
import { finish } from '../shell/form-result';

/**
 * A pay group's account codes for the payroll journal (owner pick, 8 Dec 2026). Payroll checks the
 * codes, the version and `payroll.manage` whatever this form sends. An optional account left empty
 * is sent as empty, which clears it, so the group falls back to the account above it again.
 */
export const saveAccounts = async (form: FormData): Promise<void> =>
  finish(
    await apiSend('PATCH', `/payroll/groups/${segment(form, 'payrollGroupId')}/accounts`, {
      expectedVersion: optionalNumber(form, 'version') ?? 0,
      expenseAccount: text(form, 'expenseAccount'),
      deductionAccount: text(form, 'deductionAccount'),
      payableAccount: text(form, 'payableAccount'),
      employerCostAccount: text(form, 'employerCostAccount'),
      socialSecurityPayableAccount: text(form, 'socialSecurityPayableAccount'),
      taxPayableAccount: text(form, 'taxPayableAccount'),
    }),
    backOf(form),
    'admin.result.payrollAccountsSaved',
  );

/** Which pay an overtime hour is priced from (8 Dec 2026). Payroll checks the value and version. */
export const saveOvertimeBase = async (form: FormData): Promise<void> =>
  finish(
    await apiSend('PATCH', `/payroll/groups/${segment(form, 'payrollGroupId')}/overtime`, {
      expectedVersion: optionalNumber(form, 'version') ?? 0,
      overtimeBase: text(form, 'overtimeBase'),
    }),
    backOf(form),
    'admin.result.payrollOvertimeSaved',
  );

/** Extra monthly salaries a year, 13th and on (12 Dec 2026). Payroll checks the value and version. */
export const saveExtraSalaries = async (form: FormData): Promise<void> =>
  finish(
    await apiSend('PATCH', `/payroll/groups/${segment(form, 'payrollGroupId')}/extra-salaries`, {
      expectedVersion: optionalNumber(form, 'version') ?? 0,
      extraSalariesPerYear: optionalNumber(form, 'extraSalariesPerYear') ?? 0,
    }),
    backOf(form),
    'admin.result.payrollExtraSalariesSaved',
  );
