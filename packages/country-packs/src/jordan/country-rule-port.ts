import { calculateJordanPayslip, type JordanPayslip, type MonthlyComponent } from './payslip.js';
import { DEFAULT_PROFILE, type JordanEmployeeProfile } from './profile.js';
import { jordanProfileFromDocument } from './profile-document.js';
import {
  overtimeExplanation,
  overtimeLines,
  type OvertimeBase,
  type OvertimeClaim,
  type OvertimeLine,
} from './overtime.js';

/**
 * The Jordan pack as Payroll's `CountryRulePort`.
 *
 * The shapes below restate the slice of `@work/payroll`'s port this adapter reads, rather than
 * importing it: a country pack depends on no module, and TypeScript's structural typing is what
 * checks, in the API's composition root, that the two agree.
 */

export const JORDAN_PACK_ID = 'jo';
/** Bumped whenever a rule value or the calculation changes. Recorded on every statutory line. */
export const JORDAN_PACK_VERSION = '2026.12.08-2';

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
    /** Approved overtime claims Leave published for the period (8 Dec 2026). */
    readonly leave?: { readonly overtime?: readonly OvertimeClaim[] };
  };
  /** Which pay an overtime hour is priced from; the pay group's setting. Default `fixed_pay`. */
  readonly overtimeBase?: string;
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

export interface JordanCountryRuleOptions {
  /**
   * The employee's statutory profile for the period (residency, family-status certificate,
   * documented exemptions, SSC category, reported SSC wage). Pure lookup over data the caller has
   * already loaded. When this option is absent the pack reads the `JO` profile captured into the
   * run's snapshot; with neither, the default profile: personal exemption only, private sector.
   */
  readonly profileFor?: (
    employmentId: string,
    periodEnd: string,
  ) => JordanEmployeeProfile | undefined;
}

/** Statutory deduction codes, stable across versions: payslips and accounting key on them. */
export const JORDAN_DEDUCTION_CODES = {
  socialSecurity: 'jo-ssc-employee',
  incomeTax: 'jo-income-tax',
  nationalContribution: 'jo-national-contribution',
} as const;

export interface JordanCountryRulePort {
  readonly apply: (input: PortInput) => PortOutput | undefined;
}

export const jordanCountryRules = (
  options: JordanCountryRuleOptions = {},
): JordanCountryRulePort => ({
  apply: (input: PortInput): PortOutput | undefined => {
    if (input.countryCode !== 'JO') return undefined;
    // Statutory figures are in dinars. A block paid in another currency is not converted here.
    if (input.currencyCode !== 'JOD' || input.currencyExponent !== 3) return undefined;

    const profile =
      options.profileFor === undefined
        ? recordedProfile(input)
        : (options.profileFor(input.snapshot.employmentId, input.periodEnd) ?? DEFAULT_PROFILE);
    if (profile === 'unreadable') return unreadableProfile(input);

    const recurring = recurringInForce(input);
    const overtime = overtimeLines(
      input.snapshot.leave?.overtime ?? [],
      recurring,
      baseOf(input.overtimeBase),
      input.periodEnd,
    );
    const payslip = calculateJordanPayslip({
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      paid: [
        ...input.earnings.map((line) => ({
          componentCode: line.componentCode,
          payrollTreatmentCode: line.payrollTreatmentCode,
          amountMinor: line.amount.amountMinor,
        })),
        ...overtime.map((line) => ({
          componentCode: line.code,
          payrollTreatmentCode: 'jo.overtime',
          amountMinor: line.amountMinor,
        })),
      ],
      payReductionsMinor: input.deductions
        .filter((line) => line.deductionSource === 'unpaid_leave')
        .reduce((total, line) => total + line.amount.amountMinor, 0n),
      recurring,
      profile,
    });

    const blocking = payslip.warnings.filter((warning) => warning.severity === 'blocking');
    if (blocking.length > 0) {
      return {
        earnings: [],
        deductions: [],
        blockers: blocking.map((warning) => ({
          code: `jo_${warning.code}`.slice(0, 64),
          detail: { message: warning.en, messageAr: warning.ar, packVersion: JORDAN_PACK_VERSION },
        })),
      };
    }

    return { earnings: overtime.map(overtimeLineOf), deductions: linesOf(payslip) };
  },
});

/**
 * The `JO` profile from the snapshot, the default when nothing was recorded, or `unreadable` when a
 * recorded document no longer passes the parser. Unreadable is refused rather than defaulted: the
 * default would quietly drop an exemption somebody recorded.
 */
const recordedProfile = (input: PortInput): JordanEmployeeProfile | 'unreadable' => {
  const recorded = input.snapshot.statutoryProfiles?.find((entry) => entry.countryCode === 'JO');
  if (recorded === undefined) return DEFAULT_PROFILE;
  return jordanProfileFromDocument(recorded.profile) ?? 'unreadable';
};

const unreadableProfile = (input: PortInput): PortOutput => {
  const version = input.snapshot.statutoryProfiles?.find((e) => e.countryCode === 'JO');
  return {
    earnings: [],
    deductions: [],
    blockers: [
      {
        code: 'jo_statutory_profile_unreadable',
        detail: {
          message:
            "The employee's recorded Jordan statutory profile is no longer valid. Record it again.",
          messageAr: 'الملف الضريبي والضماني المسجل للموظف لم يعد صالحاً. يرجى تسجيله من جديد.',
          profileVersion: String(version?.profileVersion ?? ''),
          packVersion: JORDAN_PACK_VERSION,
        },
      },
    ],
  };
};

const baseOf = (value: string | undefined): OvertimeBase =>
  value === 'basic' ? 'basic' : 'fixed_pay';

/** An overtime line as the payslip shows it: hours, hourly wage and rate in its explanation. */
const overtimeLineOf = (line: OvertimeLine): PortLine => {
  const explanation = overtimeExplanation(line);
  return {
    code: line.code,
    payrollTreatmentCode: 'jo.overtime',
    amount: money(line.amountMinor),
    calculationReason:
      line.code === 'jo-overtime-150' ? 'jo_overtime_rest_day' : 'jo_overtime_working_day',
    statutorySourceCode: 'JO-LL-Art59',
    statutory: {
      packId: JORDAN_PACK_ID,
      packVersion: JORDAN_PACK_VERSION,
      ruleIds: [line.ruleId],
      explanationEn: explanation.en,
      explanationAr: explanation.ar,
      warnings: line.unconfirmedDates.length > 0 ? ['overtime_day_not_confirmed'] : [],
      overtimeMinutes: line.minutes,
      overtimeRateBasisPoints: line.rateBasisPoints,
      hourlyWageMinor: line.hourlyMinor.toString(),
      overtimeBaseMinor: line.monthlyBaseMinor.toString(),
      claimIds: line.claimIds,
    },
  };
};

const money = (amountMinor: bigint): Money => ({
  amountMinor,
  currencyCode: 'JOD',
  currencyExponent: 3,
});

const linesOf = (payslip: JordanPayslip): PortLine[] => {
  const warnings = payslip.warnings.filter((w) => w.severity !== 'info').map((w) => w.code);
  const base = {
    packId: JORDAN_PACK_ID,
    packVersion: JORDAN_PACK_VERSION,
    explanationEn: payslip.explanation.en,
    explanationAr: payslip.explanation.ar,
    warnings,
  };
  const lines: PortLine[] = [];

  if (payslip.ssc !== undefined) {
    lines.push({
      code: JORDAN_DEDUCTION_CODES.socialSecurity,
      payrollTreatmentCode: 'statutory',
      amount: money(payslip.ssc.employeeMinor),
      calculationReason: 'jo_social_security_employee_share',
      statutorySourceCode: 'JO-SSL-Art59-48',
      priority: 10,
      statutory: {
        ...base,
        liabilityKind: 'social_security',
        ruleIds: payslip.ssc.ruleIds,
        contributionWageMinor: payslip.ssc.contributionWageMinor.toString(),
        employeeRateBasisPoints: Number(payslip.ssc.employeeRateBasisPoints),
        employerRateBasisPoints: Number(payslip.ssc.employerRateBasisPoints),
        employerContributionMinor: payslip.ssc.employerMinor.toString(),
      },
    });
  }

  if (payslip.withholding !== undefined) {
    lines.push({
      code: JORDAN_DEDUCTION_CODES.incomeTax,
      payrollTreatmentCode: 'statutory',
      amount: money(payslip.withholding.incomeTax.taxMinor),
      calculationReason: 'jo_income_tax_withholding',
      statutorySourceCode: 'JO-ISTD-WHT-2-2019-Art3',
      priority: 11,
      statutory: { ...base, liabilityKind: 'income_tax', ruleIds: payslip.withholding.ruleIds },
    });
    if (payslip.withholding.nationalContributionMinor > 0n) {
      lines.push({
        code: JORDAN_DEDUCTION_CODES.nationalContribution,
        payrollTreatmentCode: 'statutory',
        amount: money(payslip.withholding.nationalContributionMinor),
        calculationReason: 'jo_national_contribution',
        statutorySourceCode: 'JO-ITL-Art11-NC',
        priority: 12,
        statutory: {
          ...base,
          liabilityKind: 'income_tax',
          ruleIds: payslip.withholding.ruleIds,
        },
      });
    }
  }

  return lines;
};

/**
 * Each recurring component at its full monthly amount, as in force at the end of the period.
 *
 * The SSC wage is a monthly wage, not the prorated pay of a partial month (a fraction of a month
 * counts as a month, Law Art. 21(D)).
 */
const recurringInForce = (input: PortInput): MonthlyComponent[] => {
  const block = input.snapshot.compensation?.currencies.find(
    (c) => c.currencyCode === input.currencyCode,
  );
  if (block === undefined) return [];

  const latest = new Map<string, (typeof block.recurring)[number]>();
  for (const component of block.recurring) {
    const active =
      component.effectiveFrom <= input.periodEnd &&
      (component.effectiveTo === undefined || component.effectiveTo >= input.periodStart);
    if (!active) continue;
    const seen = latest.get(component.componentCode);
    if (seen === undefined || seen.effectiveFrom < component.effectiveFrom) {
      latest.set(component.componentCode, component);
    }
  }

  return [...latest.values()].map((component) => ({
    componentCode: component.componentCode,
    payrollTreatmentCode: component.payrollTreatmentCode,
    fullMonthAmountMinor: component.amount.amountMinor,
  }));
};
