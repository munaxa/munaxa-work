import type { Command, CommandHandler, Query, QueryHandler, WorkModule } from '@work/kernel';

import { cancelLoanHandler, recordLoanHandler } from './loan.use-case.js';
import {
  listLoansHandler,
  readLoanHandler,
  readMyLoansHandler,
  readPayrollTermsHandler,
} from './loans-queries.js';
import { ALL_LOANS_PERMISSIONS, LoansPermissions } from './loans-permissions.js';
import type { LoansDependencies } from './loans-dependencies.js';

/** Loans and salary advances (Phase 10.1, owner 8 Dec 2026): HR records, payroll deducts. */
export const loansModule = (dependencies: LoansDependencies): WorkModule => ({
  name: 'loans',

  commands: [
    recordLoanHandler(dependencies),
    cancelLoanHandler(dependencies),
  ] as readonly CommandHandler<Command, unknown>[],

  queries: [
    listLoansHandler(dependencies),
    readLoanHandler(dependencies),
    readMyLoansHandler(dependencies),
    readPayrollTermsHandler(dependencies),
  ] as readonly QueryHandler<Query, unknown>[],

  navigation: [
    { key: 'loans.loans', path: '/loans', permission: LoansPermissions.read, order: 66 },
  ],

  permissions: ALL_LOANS_PERMISSIONS,
});
