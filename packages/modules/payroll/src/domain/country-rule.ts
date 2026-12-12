import type { MoneyAmount } from './money-amount.js';
import type { DeductionLine, EarningLine, StatutoryLineDetail } from './payroll-lines.js';
import type { EmploymentSnapshot } from './payroll-snapshot.js';
import type { RoundingMode } from './payroll-vocabulary.js';

/**
 * The seam between a generic payroll engine and a jurisdiction's law.
 *
 * Packs live in `packages/country-packs` (Jordan is the first). No rate, threshold, bracket,
 * formula or authority name appears anywhere in this module: the law is the pack's, and this module
 * only folds a pack's lines in. A tenant with no pack gets a payroll with no statutory lines, which
 * is a correct generic payroll rather than a broken one (ADR-0067).
 *
 * Four properties make the interface worth defining before anything satisfies it:
 *
 * **It is pure.** Snapshot in, lines out. A pack cannot query the database, read a clock or call
 * another module — so a five-year-old payroll can be reproduced under the rules that were in force,
 * which is the entire reason the calculation is reproducible at all (ADR-0064).
 *
 * **It is versioned.** The pack identifier and version are pinned on the run and recorded in the
 * snapshot, so "which rules applied" is a fact about the run rather than a lookup that has moved on.
 *
 * **It is additive.** A pack contributes lines; it does not rewrite the generic ones. What Payroll
 * calculated from a contract stays visible beside what a statute added.
 *
 * **Its output is labelled.** Every line carries a `statutorySourceCode`, so a statutory figure is
 * distinguishable from a tenant one on a payslip and in an audit — which is what an employee
 * disputing a deduction actually needs to know.
 */

/** What the engine hands a pack: the facts, and what the generic stages already produced. */
export interface CountryRuleInput {
  readonly countryCode: string;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly snapshot: EmploymentSnapshot;
  readonly currencyCode: string;
  readonly currencyExponent: number;
  readonly earnings: readonly EarningLine[];
  readonly deductions: readonly DeductionLine[];
  readonly gross: MoneyAmount;
  /** Which pay an overtime hour is priced from: the pay group's setting, when it has one. */
  readonly overtimeBase?: string;
  /** Extra monthly salaries a year the pay group pays (13th, 14th): 0 or absent for none. */
  readonly extraSalariesPerYear?: number;
}

/** A line a pack asks for, before the engine gives it an identifier and a sequence. */
export interface CountryRuleLine {
  readonly code: string;
  readonly payrollTreatmentCode: string;
  readonly amount: MoneyAmount;
  readonly calculationReason: string;
  readonly statutorySourceCode: string;
  readonly priority?: number;
  readonly statutory?: StatutoryLineDetail;
}

/**
 * A reason the pack could not produce a statutory figure it should have produced.
 *
 * Reported as a payroll exception, and the employment gets **no result** for the currency: a payslip
 * without the income tax the law requires looks exactly like a correct payslip, and a run carrying
 * an unresolved exception cannot be finalized.
 */
export interface CountryRuleBlocker {
  readonly code: string;
  readonly detail?: Readonly<Record<string, string>>;
}

/**
 * What a pack returns.
 *
 * `netFloor` is the one place a pack may constrain the generic engine rather than add to it: a
 * statutory minimum take-home, applied by reducing lower-priority deductions in priority order
 * using an exact allocation, so the reduction sums back and nothing is invented. `roundingOverride`
 * applies to the pack's **own** lines only — a pack may say how its statute rounds; it may not
 * restate how a tenant's allowance was rounded.
 */
export interface CountryRuleOutput {
  readonly earnings: readonly CountryRuleLine[];
  readonly deductions: readonly CountryRuleLine[];
  readonly netFloor?: MoneyAmount;
  readonly roundingOverride?: RoundingMode;
  readonly blockers?: readonly CountryRuleBlocker[];
}

export type { StatutoryLineDetail } from './payroll-lines.js';
import type { InstalmentCap } from './loan-deductions.js';
export type { InstalmentCap } from './loan-deductions.js';

export interface CountryRulePort {
  /** The pack in force for a country at a version, or nothing where none is configured. */
  apply(input: CountryRuleInput): CountryRuleOutput | undefined;
  /**
   * The most one loan or advance instalment may take from a month's wage, where the country's law
   * states it (Jordan: Labour Law Art. 47(A), 10%). Absent: no cap beyond net pay itself.
   */
  instalmentCap?(countryCode: string, periodEnd: string): InstalmentCap | undefined;
}

/**
 * The port that applies no statutory rule for any country.
 *
 * The default for tests and for any composition that has not chosen a pack: a payroll calculated
 * with no statutory line, rather than one calculated with a plausible-looking guess at somebody's
 * tax law. Country packs (`@work/country-packs`) are composed in by the API.
 */
export const noCountryRules: CountryRulePort = {
  apply: () => undefined,
};
