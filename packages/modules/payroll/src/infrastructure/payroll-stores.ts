import type { PayrollStores } from '../application/payroll-ports.js';
import {
  PostgresDeductionDefinitionRepository,
  PostgresGroupRepository,
  PostgresPeriodRepository,
} from './definition.repository.js';
import {
  PostgresAdjustmentRepository,
  PostgresDecisionRepository,
  PostgresReconciliationRepository,
} from './record.repository.js';
import {
  PostgresAccountingRepository,
  PostgresDashboardRepository,
  PostgresPaymentRepository,
} from './output.repository.js';
import { PostgresResultRepository } from './result.repository.js';
import {
  PostgresDeductionLineRepository,
  PostgresEarningLineRepository,
  PostgresExceptionRepository,
} from './line.repository.js';
import { PostgresRunRepository } from './run.repository.js';
import { PostgresSnapshotRepository } from './snapshot.repository.js';
import { PostgresStatutoryProfileRepository } from './statutory-profile.repository.js';
import { PostgresBankAccountRepository } from './bank-account.repository.js';
import { PostgresProvidentFundRepository } from './provident-fund.repository.js';
import { PostgresResultCheckRepository } from './result-check.repository.js';
import { PostgresCompanyLogoRepository } from './company-logo.repository.js';
import { loanRepayments, loansMovedSinceCapture, loansOnRun } from './loan-repayments.query.js';
import { PostgresReviewItemsQuery } from './review-items.query.js';

/**
 * The production stores, assembled.
 *
 * Stateless, so one instance each is enough: every method takes the transaction it works in, which
 * is what keeps a use case from reading outside the unit of work it is writing to.
 */
export const postgresPayrollStores = (): PayrollStores => ({
  groups: new PostgresGroupRepository(),
  deductionDefinitions: new PostgresDeductionDefinitionRepository(),
  periods: new PostgresPeriodRepository(),
  runs: new PostgresRunRepository(),
  snapshots: new PostgresSnapshotRepository(),
  results: new PostgresResultRepository(),
  earnings: new PostgresEarningLineRepository(),
  deductions: new PostgresDeductionLineRepository(),
  exceptions: new PostgresExceptionRepository(),
  adjustments: new PostgresAdjustmentRepository(),
  decisions: new PostgresDecisionRepository(),
  reconciliations: new PostgresReconciliationRepository(),
  accounting: new PostgresAccountingRepository(),
  payments: new PostgresPaymentRepository(),
  dashboard: new PostgresDashboardRepository(),
  statutoryProfiles: new PostgresStatutoryProfileRepository(),
  companyLogo: new PostgresCompanyLogoRepository(),
  loanRepayments: {
    repaymentsFor: loanRepayments,
    movedSinceCapture: loansMovedSinceCapture,
    loansOnRun,
  },
  bankAccounts: new PostgresBankAccountRepository(),
  providentFunds: new PostgresProvidentFundRepository(),
  reviews: new PostgresReviewItemsQuery(),
  resultChecks: new PostgresResultCheckRepository(),
});
