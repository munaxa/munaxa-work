import { loansModule, PostgresLoanRepository } from '@work/loans';
import { systemClock } from '@work/payroll';
import type { UnitOfWork, WorkModule } from '@work/kernel';

import type { Asking } from '../payroll/asking.js';
import {
  LoansAudienceDirectory,
  LoansEmploymentDirectory,
  LoansRepaymentSource,
} from './loans-sources.js';

/**
 * Loans' composition (owner, 8 Dec 2026: "HR records loans, payroll deducts"): its table, and three
 * bounded reads of Employment, Payroll and Identity. Payroll reads Loans back through
 * `loans.payroll-terms` from its own composition; neither writes to the other.
 */
export const loansModuleFor = (unitOfWork: UnitOfWork, dispatcher: Asking): WorkModule =>
  loansModule({
    unitOfWork,
    loans: new PostgresLoanRepository(),
    repayments: new LoansRepaymentSource(dispatcher),
    employments: new LoansEmploymentDirectory(dispatcher),
    audience: new LoansAudienceDirectory(dispatcher),
    clock: systemClock,
  });
