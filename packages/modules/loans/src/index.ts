/**
 * Loans and salary advances — Phase 10.1, as the owner chose it on 8 Dec 2026: "HR records loans,
 * payroll deducts". No employee application, no guarantor, no interest.
 *
 * **What it holds:** the loan as HR recorded it — employment, amount, monthly instalments, first
 * month. **What it does not:** a balance. Payroll is the only source of a repayment (AD-005); the
 * balance and the schedule are derived from Payroll's finalized loan lines every time they are read.
 */

export * from './contracts/index.js';

export { loansModule } from './application/loans-module.js';
export {
  ALL_LOANS_PERMISSIONS,
  LoansPermissions,
  type LoansPermission,
} from './application/loans-permissions.js';
export type { LoansDependencies } from './application/loans-dependencies.js';
export type {
  Clock,
  EmploymentDirectoryPort,
  LoanFilter,
  LoansAudiencePort,
  LoanStore,
  RepaymentSourcePort,
} from './application/loans-ports.js';
export type { CancelLoan, RecordLoan } from './application/loan.use-case.js';
export type {
  ListLoans,
  ReadLoan,
  ReadMyLoans,
  ReadPayrollTerms,
} from './application/loans-queries.js';
export { inMemoryLoanStore } from './application/in-memory-stores.js';
export { PostgresLoanRepository } from './infrastructure/loan.repository.js';
export { LoansDispatcher } from './api/loans-dispatcher.js';
export { LoansController, MyLoansController } from './api/loans.controller.js';
export { LOAN_KINDS, LOAN_STATES, MAX_INSTALMENTS } from './domain/loan.js';
export type { LoanKind, LoanState, Repayment } from './domain/loan.js';
