/**
 * Statutory content by country. Jordan is the first pack: income tax withholding, national
 * contribution and Social Security, as effective-dated rules with their sources and verification
 * status, a pure calculation engine, and the adapter that plugs it into Payroll.
 *
 * Every figure is in `jordan/rules.ts`; nothing else in the repository holds a Jordanian rate.
 */
export {
  APPLICABLE_STATUSES,
  isApplicable,
  overlaps,
  ruleInForce,
  type Confidence,
  type LegalSource,
  type Rule,
  type RuleMetadata,
  type SourceCitation,
  type VerificationStatus,
} from './core/rules.js';
export { BASIS_POINTS, formatMinor, formatRate, percentOf } from './core/money.js';
export type { TraceStep, Warning } from './core/trace.js';

export { JORDAN_SOURCES, jordanSource } from './jordan/sources.js';
export * as jordanRules from './jordan/rules.js';
export { COMPONENT_CLASSES, classifyComponent, type ComponentClass } from './jordan/components.js';
export { DEFAULT_PROFILE, type JordanEmployeeProfile } from './jordan/profile.js';
export {
  SSC_CATEGORIES,
  jordanProfileFromDocument,
  parseJordanProfile,
  type JordanProfileCheck,
} from './jordan/profile-document.js';
export { exemptionsFor, type ExemptionLine, type ExemptionResult } from './jordan/exemptions.js';
export {
  annualLiability,
  monthlyWithholding,
  progressive,
  type AnnualLiability,
  type WithholdingResult,
} from './jordan/income-tax.js';
export { socialSecurity, type SscResult } from './jordan/social-security.js';
/** The twenty hand-computed examples the handbook prints and the test suite asserts. */
export { WORKED_EXAMPLES, type WorkedExample } from './jordan/worked-examples.js';
export {
  calculateJordanPayslip,
  type JordanPayslip,
  type JordanPayslipInput,
  type MonthlyComponent,
  type PaidComponent,
} from './jordan/payslip.js';
export {
  JORDAN_DEDUCTION_CODES,
  JORDAN_PACK_ID,
  JORDAN_PACK_VERSION,
  jordanCountryRules,
  type JordanCountryRuleOptions,
} from './jordan/country-rule-port.js';
