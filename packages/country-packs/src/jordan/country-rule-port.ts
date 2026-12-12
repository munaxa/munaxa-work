import { calculateJordanPayslip, type JordanPayslip, type MonthlyComponent } from './payslip.js';
import type { JordanEmployeeProfile } from './profile.js';
import { jordanProfileFromDocument } from './profile-document.js';
import { addedEarnings, endOfServiceTaxLineOf, money } from './added-earnings.js';
import { endOfServiceTax } from './end-of-service.js';
import { JORDAN_PACK_ID, JORDAN_PACK_VERSION } from './pack-version.js';
import { ADVANCE_INSTALMENT_CAPS } from './labour-rules.js';
import { ruleInForce } from '../core/rules.js';

/**
 * The Jordan pack as Payroll's `CountryRulePort`.
 *
 * The shapes below restate the slice of `@work/payroll`'s port this adapter reads, rather than
 * importing it: a country pack depends on no module, and TypeScript's structural typing is what
 * checks, in the API's composition root, that the two agree.
 */

export { JORDAN_PACK_ID, JORDAN_PACK_VERSION } from './pack-version.js';

export type { Money, PortInput, PortLine, PortOutput, StatutoryDetail } from './port-shapes.js';
import type { PortInput, PortLine, PortOutput } from './port-shapes.js';

export interface JordanCountryRuleOptions {
  /**
   * The employee's statutory profile for the period (residency, family-status certificate,
   * documented exemptions, SSC category, reported SSC wage). Pure lookup over data the caller has
   * already loaded. When this option is absent the pack reads the `JO` profile captured into the
   * run's snapshot. **With neither, the employee is blocked**: a default (resident, personal
   * exemption, private sector) silently under-withheld non-residents (independent audit 9 Dec).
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
  /** Labour Law Art. 47(A): one loan or advance instalment takes at most 10% of the wage. */
  readonly instalmentCap: (
    countryCode: string,
    periodEnd: string,
  ) => { readonly basisPoints: number; readonly ruleId: string } | undefined;
}

export const jordanCountryRules = (
  options: JordanCountryRuleOptions = {},
): JordanCountryRulePort => ({
  apply: (input: PortInput): PortOutput | undefined => {
    if (input.countryCode !== 'JO') return undefined;
    const resolved = profileOrBlock(input, options);
    if (!resolved.ok) return resolved.output;
    const profile = resolved.profile;

    const recurring = recurringInForce(input);
    const added = addedEarnings(input, recurring, profile);
    const gratuityTax = endOfServiceTax(
      added.endOfServiceMinor,
      input.snapshot.employment,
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
        ...added.paid,
      ],
      payReductionsMinor: input.deductions
        .filter((line) => line.deductionSource === 'unpaid_leave')
        .reduce((total, line) => total + line.amount.amountMinor, 0n),
      recurring,
      profile,
      endOfServiceTaxed: gratuityTax !== undefined,
      ...(input.snapshot.employment === undefined
        ? {}
        : { employmentStart: input.snapshot.employment.startDate }),
      ...(input.extraSalariesPerYear === undefined
        ? {}
        : { extraSalariesPerYear: input.extraSalariesPerYear }),
    });

    return (
      blockedOutput(payslip) ?? {
        earnings: added.lines,
        deductions: [
          ...linesOf(payslip),
          ...(gratuityTax === undefined ? [] : [endOfServiceTaxLineOf(gratuityTax)]),
        ],
      }
    );
  },
  instalmentCap: (countryCode, periodEnd) => {
    if (countryCode !== 'JO') return undefined;
    const rule = ruleInForce(ADVANCE_INSTALMENT_CAPS, periodEnd);
    return rule === undefined
      ? undefined
      : { basisPoints: rule.value.basisPoints, ruleId: rule.ruleId };
  },
});

const blockedOutput = (
  payslip: ReturnType<typeof calculateJordanPayslip>,
): PortOutput | undefined => {
  const blocking = payslip.warnings.filter((warning) => warning.severity === 'blocking');
  if (blocking.length === 0) return undefined;
  return {
    earnings: [],
    deductions: [],
    blockers: blocking.map((warning) => ({
      code: `jo_${warning.code}`.slice(0, 64),
      detail: { message: warning.en, messageAr: warning.ar, packVersion: JORDAN_PACK_VERSION },
    })),
  };
};

/**
 * The profile to calculate with, or why this employee is held instead.
 *
 * Statutory figures are in dinars and nothing here converts. A block paid in another currency used
 * to be paid with **no** Social Security and no income tax at all (independent audit 9 Dec,
 * finding 1); it is now held for HR to pay that person in dinars. An employee with no recorded
 * profile is held too, rather than withheld from as a resident (finding 2).
 */
const profileOrBlock = (
  input: PortInput,
  options: JordanCountryRuleOptions,
):
  | { readonly ok: true; readonly profile: JordanEmployeeProfile }
  | { readonly ok: false; readonly output: PortOutput } => {
  if (input.currencyCode !== 'JOD' || input.currencyExponent !== 3) {
    const output = blockedBy('jo_currency_not_supported', CURRENCY_MESSAGE, {
      currencyCode: input.currencyCode,
    });
    return { ok: false, output };
  }
  const profile =
    options.profileFor === undefined
      ? recordedProfile(input)
      : (options.profileFor(input.snapshot.employmentId, input.periodEnd) ?? 'missing');
  if (profile === 'missing') {
    return { ok: false, output: blockedBy('jo_statutory_profile_missing', MISSING_MESSAGE) };
  }
  if (profile === 'unreadable') return { ok: false, output: unreadableProfile(input) };
  return { ok: true, profile };
};

/**
 * The `JO` profile from the snapshot, `missing` when nothing was recorded, or `unreadable` when a
 * recorded document no longer passes the parser. Neither is defaulted: a default would quietly
 * withhold as a resident from a non-resident, or drop an exemption somebody recorded.
 */
const recordedProfile = (input: PortInput): JordanEmployeeProfile | 'missing' | 'unreadable' => {
  const recorded = input.snapshot.statutoryProfiles?.find((entry) => entry.countryCode === 'JO');
  if (recorded === undefined) return 'missing';
  return jordanProfileFromDocument(recorded.profile) ?? 'unreadable';
};

interface Message {
  readonly en: string;
  readonly ar: string;
}

const CURRENCY_MESSAGE: Message = {
  en: 'Jordan Social Security and income tax are worked out in Jordanian dinars, but this pay is in another currency. Pay this employee in JOD.',
  ar: 'يُحتسب الضمان الاجتماعي وضريبة الدخل في الأردن بالدينار الأردني، لكن هذا الراتب بعملة أخرى. ادفع لهذا الموظف بالدينار الأردني.',
};

const MISSING_MESSAGE: Message = {
  en: "This employee has no Jordan tax and Social Security profile. Record it on the employee's payroll profile page (residency, exemptions, Social Security category), then calculate again.",
  ar: 'لا يوجد لهذا الموظف ملف ضريبي وضماني أردني. سجّله في صفحة ملف الرواتب للموظف (الإقامة، الإعفاءات، فئة الضمان الاجتماعي)، ثم احسب من جديد.',
};

/** One blocker and nothing else: the employee is held as an exception until HR acts. */
const blockedBy = (
  code: string,
  message: Message,
  extra: Readonly<Record<string, string>> = {},
): PortOutput => ({
  earnings: [],
  deductions: [],
  blockers: [
    {
      code,
      detail: {
        message: message.en,
        messageAr: message.ar,
        ...extra,
        packVersion: JORDAN_PACK_VERSION,
      },
    },
  ],
});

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
    effectiveFrom: component.effectiveFrom,
  }));
};
