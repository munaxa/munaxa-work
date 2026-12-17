/**
 * `@work/payroll` — what is actually paid for a period.
 *
 * What this package exports is deliberately narrow: the published contracts other modules and the
 * composition root may depend on, and nothing that would let a caller reach past them.
 *
 * The five **source ports are exported as types only**. The composition root implements them against
 * the owning modules' published queries under bounded service grants (ADR-0043); a concrete adapter
 * exported from here would be Payroll deciding how Employment, Attendance, Leave, Compensation and
 * Organization are reached.
 *
 * `leaveUnavailable` and `attendanceUnavailable` **are** exported, because they are the honest
 * adapters for a composition without those contracts — they answer "unknown" rather than "nothing",
 * so a missing capability produces a recorded reason instead of a silent zero.
 *
 * `noCountryRules` is exported for tests and compositions without a pack: it returns nothing for
 * every country (ADR-0067). Country packs live in `@work/country-packs` and are composed by the API.
 */

export * from './contracts/index.js';

export { payrollModule } from './application/payroll-module.js';
export { ALL_PAYROLL_PERMISSIONS, PayrollPermissions } from './application/payroll-permissions.js';
export type { PayrollPermission } from './application/payroll-permissions.js';

export {
  attendanceUnavailable,
  leaveUnavailable,
  sourceAnswered,
  sourceUnavailable,
  systemClock,
} from './application/cross-module-ports.js';
export type {
  AttendanceSourcePort,
  Clock,
  CompensationSourcePort,
  EmploymentSourcePort,
  LeaveSourcePort,
  LegalEntityForPayroll,
  OrganizationSourcePort,
  PeriodWindow,
  SourceAnswer,
} from './application/cross-module-ports.js';

export type { PayrollDependencies } from './application/payroll-dependencies.js';
export { noPayrollAudience } from './application/payroll-audience-port.js';
export type { PayrollAudiencePort } from './application/payroll-audience-port.js';
export { MAX_OWN_PAYSLIPS } from './application/self-service-queries.js';
export type {
  OwnPayslipLine,
  OwnPayslipSummary,
  OwnPayslipView,
  OwnPayslipsView,
  OwnStatutoryDetail,
  ReadMyPayslip,
  ReadMyPayslips,
} from './application/self-service-queries.js';
export type { PayrollStores } from './application/payroll-ports.js';
export type {
  Bilingual,
  PayslipDocumentView,
  PayslipHeader,
  PayslipHeaderAnswer,
  PayslipHeaderPort,
  PayslipHeaderRequest,
  ReadMyPayslipDocument,
  ReadPayslipDocument,
} from './application/payslip-document.js';
export type {
  CompanyLogoFile,
  ReadCompanyLogo,
  ReadMyCompanyLogo,
  RemoveCompanyLogo,
  UploadCompanyLogo,
} from './application/company-logo.use-case.js';
export { LOGO_MAX_BYTES, LOGO_MEDIA_TYPES } from './domain/company-logo.js';
export type { ReadBankAccount, RecordBankAccount } from './application/bank-account.use-case.js';
export type {
  ReadProvidentFund,
  RecordProvidentFund,
  RecordProvidentMember,
} from './application/provident-fund.use-case.js';
export { checkedIban, ibanInGroups } from './domain/iban.js';
export type { LoanSourcePort, LoanTerms } from './application/loan-source-port.js';
export { noLoans } from './application/loan-source-port.js';
export type {
  LoanRepaymentView,
  ReadLoanRepayments,
} from './application/loan-repayment-queries.js';
export { MAX_LOANS_PER_ASK } from './application/loan-repayment-queries.js';
export type { InstalmentCap } from './domain/loan-deductions.js';
export type {
  StatutoryProfileCheck,
  StatutoryProfileFacts,
  StatutoryProfileValidators,
} from './domain/statutory-profile.js';

export { noCountryRules } from './domain/country-rule.js';
export type {
  CountryRuleBlocker,
  CountryRuleInput,
  CountryRuleLine,
  CountryRuleOutput,
  CountryRulePort,
  StatutoryLineDetail,
} from './domain/country-rule.js';

export { CALCULATION_VERSION } from './domain/payroll-calculation.js';
export type {
  AttendanceFacts,
  CompensationCurrencyFacts,
  CompensationFacts,
  EmploymentFacts,
  EmploymentSnapshot,
  LeaveFacts,
  OvertimeFacts,
} from './domain/payroll-snapshot.js';
export type { MoneyAmount } from './domain/money-amount.js';

export { postgresPayrollStores } from './infrastructure/payroll-stores.js';
export { inMemoryPayrollStores } from './application/in-memory-stores.js';

/**
 * The two pure stages, published so a benchmark measures **this code** rather than a copy of it.
 *
 * `scripts/measure-payroll-performance.mjs` must report snapshot assembly and pure calculation as
 * separate numbers, and the only honest way to do that is to call the functions the production path
 * calls. A benchmark that reimplemented either would be measuring the reimplementation, and would
 * stop reflecting reality on the first change nobody mirrored.
 *
 * Neither is a second way to run a payroll: `calculateEmployment` touches no database and no clock,
 * and `captureSnapshots` reads sources and writes nothing. The command handler remains the only
 * path that persists anything.
 */
export { captureSnapshots } from './application/snapshot-capture.js';
export { calculateEmployment } from './domain/payroll-calculation.js';

/**
 * The HTTP edge. Registered by the API app's Payroll Nest module; nothing else imports it.
 *
 * Route ordering is load-bearing: `PayrollConfigurationController` declares only literal segments
 * and is registered before the controllers carrying `:parameter` segments at the same depth.
 */
export { PayrollDispatcher } from './api/payroll-dispatcher.js';
export { PayrollConfigurationController } from './api/configuration.controller.js';
export { PayrollGroupAccountsController } from './api/group-accounts.controller.js';
export { PayrollRunDeductionsController } from './api/run-deductions.controller.js';
export { PayrollRunController } from './api/run.controller.js';
export { PayrollDecisionController } from './api/decision.controller.js';
export { PayrollAdjustmentController } from './api/adjustment.controller.js';
export { PayrollResultController } from './api/result.controller.js';
export { PayrollResultCheckController } from './api/result-check.controller.js';
export { MyPayslipsController } from './api/my-payslips.controller.js';
export {
  MyPayslipDocumentController,
  PayslipDocumentController,
} from './api/payslip-document.controller.js';
export { PayrollStatutoryProfileController } from './api/statutory-profile.controller.js';
export { PayrollBankAccountController } from './api/bank-account.controller.js';
export { PayrollProvidentFundController } from './api/provident-fund.controller.js';
