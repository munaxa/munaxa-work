import type { Command, CommandHandler, Query, QueryHandler, WorkModule } from '@work/kernel';

import {
  amendPayrollGroupHandler,
  defineDeductionHandler,
  definePayrollGroupHandler,
} from './group.use-case.js';
import { movePeriodHandler, openPayrollPeriodHandler } from './period.use-case.js';
import { calculateRunHandler } from './calculation.use-case.js';
import { reconcileRunHandler } from './reconciliation.use-case.js';
import { approveRunHandler, reverseApprovalHandler } from './decision.use-case.js';
import { finalizeRunHandler } from './finalization.use-case.js';
import { reverseRunHandler } from './reversal.use-case.js';
import { recordAdjustmentHandler } from './adjustment.use-case.js';
import {
  readStatutoryProfileCoverageHandler,
  readStatutoryProfileHandler,
  recordStatutoryProfileHandler,
} from './statutory-profile.use-case.js';
import {
  listDeductionsHandler,
  listPayrollGroupsHandler,
  listPeriodsHandler,
  readPayrollDashboardHandler,
} from './definition-queries.js';
import {
  listAdjustmentReasonsHandler,
  listAdjustmentsHandler,
  listExceptionsHandler,
  listRunsHandler,
  readApprovalChainHandler,
  readReconciliationHandler,
  readRunHandler,
} from './run-queries.js';
import {
  listResultsHandler,
  listRunDeductionsHandler,
  readDeductionsHandler,
  readEarningsHandler,
  readPayslipHandler,
} from './result-queries.js';
import { readMyPayslipHandler, readMyPayslipsHandler } from './self-service-queries.js';
import { readRunReviewHandler } from './review-items.js';
import { readAccountingOutputHandler, readPaymentInstructionsHandler } from './output-queries.js';
import { ALL_PAYROLL_PERMISSIONS, PayrollPermissions } from './payroll-permissions.js';
import type { PayrollDependencies } from './payroll-dependencies.js';
import {
  mayChangeCompanyLogoHandler,
  readCompanyLogoHandler,
  readMyCompanyLogoHandler,
  removeCompanyLogoHandler,
  uploadCompanyLogoHandler,
} from './company-logo.use-case.js';
import {
  readBankAccountHandler,
  readMyBankAccountHandler,
  recordBankAccountHandler,
} from './bank-account.use-case.js';
import {
  readProvidentFundHandler,
  recordProvidentFundHandler,
  recordProvidentMemberHandler,
} from './provident-fund.use-case.js';
import { readLoanRepaymentsHandler } from './loan-repayment-queries.js';
import { readMyPayslipDocumentHandler, readPayslipDocumentHandler } from './payslip-document.js';
import { listResultChecksHandler, markResultCheckedHandler } from './result-check.use-case.js';

/**
 * Payroll's module declaration: thirteen commands, twenty queries, one navigation entry.
 *
 * Registered on the same dispatcher as every other module. Nothing here subscribes to an event —
 * the module has no `eventHandlers` at all, and that is deliberate: the dispatch is at-most-once
 * with no outbox, so a payroll that depended on one would be wrong the first time a process
 * restarted mid-dispatch. Every cross-module fact is **pulled** (ADR-0064).
 */
export const payrollModule = (dependencies: PayrollDependencies): WorkModule => ({
  name: 'payroll',

  commands: commandsOf(dependencies),
  queries: queriesOf(dependencies),

  navigation: [
    {
      key: 'payroll.runs',
      path: '/payroll',
      permission: PayrollPermissions.read,
      order: 55,
    },
  ],

  // The permissions no handler declares alone are stated here too, so the administration screen
  // offers the whole set rather than the subset that happens to be a handler's own.
  permissions: ALL_PAYROLL_PERMISSIONS,
});

const commandsOf = (
  dependencies: PayrollDependencies,
): readonly CommandHandler<Command, unknown>[] =>
  [
    definePayrollGroupHandler(dependencies),
    amendPayrollGroupHandler(dependencies),
    defineDeductionHandler(dependencies),

    openPayrollPeriodHandler(dependencies),
    movePeriodHandler(dependencies),

    calculateRunHandler(dependencies),
    reconcileRunHandler(dependencies),

    approveRunHandler(dependencies),
    reverseApprovalHandler(dependencies),

    finalizeRunHandler(dependencies),
    reverseRunHandler(dependencies),

    recordAdjustmentHandler(dependencies),

    // The employee facts a country pack reads, one append-only version per change.
    recordStatutoryProfileHandler(dependencies),

    // Employees' bank accounts for the transfer list, one version per change (ADR-0096).
    recordBankAccountHandler(dependencies),
    recordProvidentFundHandler(dependencies),
    recordProvidentMemberHandler(dependencies),

    // The company logo printed on payslips.
    uploadCompanyLogoHandler(dependencies),
    removeCompanyLogoHandler(dependencies),

    // HR's "checked" tick on a run's employees (17 Dec 2026).
    markResultCheckedHandler(dependencies),
  ] as readonly CommandHandler<Command, unknown>[];

const queriesOf = (dependencies: PayrollDependencies): readonly QueryHandler<Query, unknown>[] =>
  [
    listPayrollGroupsHandler(dependencies),
    listDeductionsHandler(dependencies),
    listPeriodsHandler(dependencies),
    readPayrollDashboardHandler(dependencies),

    listRunsHandler(dependencies),
    readRunHandler(dependencies),
    listExceptionsHandler(dependencies),
    readReconciliationHandler(dependencies),
    readApprovalChainHandler(dependencies),
    listAdjustmentsHandler(dependencies),
    listAdjustmentReasonsHandler(dependencies),

    // Everything that carries money, behind `payroll.read-result`.
    listResultsHandler(dependencies),
    readEarningsHandler(dependencies),
    readDeductionsHandler(dependencies),
    listRunDeductionsHandler(dependencies),
    readRunReviewHandler(dependencies),
    listResultChecksHandler(dependencies),
    readPayslipHandler(dependencies),
    readPayslipDocumentHandler(dependencies),
    readCompanyLogoHandler(dependencies),
    mayChangeCompanyLogoHandler(),
    readLoanRepaymentsHandler(dependencies),

    // The employee's own finalized payslips, behind `payroll.read-own`, resolved on the server.
    readMyPayslipsHandler(dependencies),
    readMyPayslipHandler(dependencies),
    readMyPayslipDocumentHandler(dependencies),
    readMyCompanyLogoHandler(dependencies),

    // The two outputs, each behind its own permission.
    readAccountingOutputHandler(dependencies),
    readPaymentInstructionsHandler(dependencies),

    // A named employee's statutory facts, behind `payroll.read-result` like their pay.
    readStatutoryProfileHandler(dependencies),
    readStatutoryProfileCoverageHandler(dependencies),
    readBankAccountHandler(dependencies),
    readMyBankAccountHandler(dependencies),
    readProvidentFundHandler(dependencies),
  ] as readonly QueryHandler<Query, unknown>[];
