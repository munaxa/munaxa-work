import type { OvertimeClaim } from './overtime.js';
import type { LeavingLeave } from './leaving.js';

/**
 * The slice of `@work/payroll`'s country-rule port the Jordan adapter reads and writes, restated
 * here (a country pack depends on no module). Kept apart from the adapter so the helpers it uses can
 * share the shapes without importing the adapter itself.
 */

export interface Money {
  readonly amountMinor: bigint;
  readonly currencyCode: string;
  readonly currencyExponent: number;
}

export interface PortInput {
  readonly countryCode: string;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly currencyCode: string;
  readonly currencyExponent: number;
  readonly snapshot: {
    readonly employmentId: string;
    /** The profile versions recorded for this employment, captured into the run's snapshot. */
    readonly statutoryProfiles?: readonly {
      readonly countryCode: string;
      readonly profileVersion: number;
      readonly profile: Readonly<Record<string, unknown>>;
    }[];
    readonly compensation?: {
      readonly currencies: readonly {
        readonly currencyCode: string;
        readonly recurring: readonly {
          readonly componentCode: string;
          readonly payrollTreatmentCode: string;
          readonly amount: Money;
          readonly effectiveFrom: string;
          readonly effectiveTo?: string;
        }[];
      }[];
    };
    /** The employment's dates, for end-of-service pay and its tax. */
    readonly employment?: { readonly startDate: string; readonly endDate?: string };
    /** Approved overtime claims Leave published for the period (8 Dec 2026). */
    readonly leave?: {
      readonly overtime?: readonly OvertimeClaim[];
      /** For a job ending in the period: annual leave not taken (Art. 63). */
      readonly unusedOnLeaving?: LeavingLeave;
    };
  };
  /** Which pay an overtime hour is priced from; the pay group's setting. Default `fixed_pay`. */
  readonly overtimeBase?: string;
  /** Extra monthly salaries a year the pay group pays (13th, 14th); 0 or absent for none. */
  readonly extraSalariesPerYear?: number;
  readonly earnings: readonly {
    readonly componentCode: string;
    readonly payrollTreatmentCode: string;
    readonly amount: Money;
  }[];
  readonly deductions: readonly { readonly deductionSource: string; readonly amount: Money }[];
}

export interface StatutoryDetail {
  readonly packId: string;
  readonly packVersion: string;
  readonly ruleIds: readonly string[];
  readonly explanationEn: string;
  readonly explanationAr: string;
  readonly warnings: readonly string[];
  readonly contributionWageMinor?: string;
  readonly employeeRateBasisPoints?: number;
  readonly employerRateBasisPoints?: number;
  readonly employerContributionMinor?: string;
  readonly liabilityKind?: 'social_security' | 'income_tax';
  /** Overtime lines: what the amount was worked out from, shown on the payslip. */
  readonly overtimeMinutes?: number;
  readonly overtimeRateBasisPoints?: number;
  readonly hourlyWageMinor?: string;
  readonly overtimeBaseMinor?: string;
  readonly claimIds?: readonly string[];
  /** Leave paid on leaving: the minutes and the daily wage. */
  readonly leaveMinutes?: number;
  readonly dailyWageMinor?: string;
  /** End-of-service pay (Art. 32): the calendar days of service and the last monthly wage. */
  readonly serviceDays?: number;
  readonly lastWageMinor?: string;
}

export interface PortLine {
  readonly code: string;
  readonly payrollTreatmentCode: string;
  readonly amount: Money;
  readonly calculationReason: string;
  readonly statutorySourceCode: string;
  readonly priority?: number;
  readonly statutory?: StatutoryDetail;
}

export interface PortOutput {
  readonly earnings: readonly PortLine[];
  readonly deductions: readonly PortLine[];
  readonly blockers?: readonly {
    readonly code: string;
    readonly detail?: Readonly<Record<string, string>>;
  }[];
}
