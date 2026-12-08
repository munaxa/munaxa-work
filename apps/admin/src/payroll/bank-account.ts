import type { BankAccountView } from '@work/payroll/contracts';

import { apiOutcome, type ApiOutcome } from '../shell/api-request';

/**
 * An employee's bank account for the salary transfer list (ADR-0096). Read and recorded with
 * `payroll.manage`; the transfer list itself is `payroll.payment`.
 */
export const BANK_ACCOUNT_MANAGE = 'payroll.manage';

export const bankAccountPath = (employmentId: string): string =>
  `/payroll/employments/${encodeURIComponent(employmentId)}/bank-account`;

export const loadBankAccount = (employmentId: string): Promise<ApiOutcome<BankAccountView>> =>
  apiOutcome<BankAccountView>(bankAccountPath(employmentId));
