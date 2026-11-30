import {
  dividedRounded,
  floorTo,
  formatMinor,
  formatRate,
  maxOf,
  minOf,
  percentOf,
  sumOf,
} from '../core/money.js';
import { isApplicable, ruleInForce, type Rule } from '../core/rules.js';
import type { TraceStep, Warning } from '../core/trace.js';

import type { ExemptionResult } from './exemptions.js';
import {
  ANNUAL_BRACKETS,
  JOD,
  MONTHLY_WITHHOLDING_BRACKETS,
  NATIONAL_CONTRIBUTION_ANNUAL,
  NATIONAL_CONTRIBUTION_MONTHLY,
  type Band,
  type Threshold,
} from './rules.js';

const DINAR = 1_000n;
const fmt = (minor: bigint): string => formatMinor(minor, 3);

export interface BandSlice {
  readonly fromMinor: bigint;
  readonly toMinor: bigint;
  readonly basisPoints: bigint;
  readonly taxMinor: bigint;
}

export interface ProgressiveResult {
  readonly baseMinor: bigint;
  readonly slices: readonly BandSlice[];
  readonly taxMinor: bigint;
}

/**
 * The marginal-rate method: each slice of income is taxed at its own band's rate.
 *
 * This is the whole reason a progressive table exists, and the test suite asserts it directly:
 * nobody's whole income is ever multiplied by their top rate.
 */
export const progressive = (baseMinor: bigint, bands: readonly Band[]): ProgressiveResult => {
  const slices: BandSlice[] = [];
  let floor = 0n;

  for (const band of bands) {
    if (baseMinor <= floor) break;
    const top = band.upToMinor === undefined ? baseMinor : minOf(baseMinor, band.upToMinor);
    const slice = top - floor;
    slices.push({
      fromMinor: floor,
      toMinor: top,
      basisPoints: band.basisPoints,
      taxMinor: percentOf(slice, band.basisPoints),
    });
    if (band.upToMinor === undefined) break;
    floor = band.upToMinor;
  }

  return { baseMinor, slices, taxMinor: sumOf(slices.map((s) => s.taxMinor)) };
};

const threshold = (baseMinor: bigint, rule: Threshold): bigint =>
  percentOf(maxOf(0n, baseMinor - rule.aboveMinor), rule.basisPoints);

// ---------------------------------------------------------------------------------------------
// Monthly withholding (what the employer deducts) and annual liability (what the law assesses)
// ---------------------------------------------------------------------------------------------

export interface WithholdingResult {
  readonly monthlyExemptionMinor: bigint;
  /** Pay above one twelfth of the exemptions, floored to the dinar. */
  readonly excessMinor: bigint;
  readonly incomeTax: ProgressiveResult;
  readonly nationalContributionMinor: bigint;
  readonly trace: readonly TraceStep[];
  readonly warnings: readonly Warning[];
  readonly ruleIds: readonly string[];
}

/**
 * Monthly employer withholding under Instructions No. 2 of 2019, Article 3(أ).
 *
 * Not annualised and not cumulative: the instruction withholds on **what is paid this month** above
 * one twelfth of the annual exemptions, using its own monthly table. A bonus paid in a month is
 * added to that month. Over- or under-withholding across the year is settled on the employee's
 * annual return, which is a different calculation (`annualLiability`).
 */
export const monthlyWithholding = (
  monthlyTaxablePayMinor: bigint,
  exemptions: ExemptionResult,
  periodDate: string,
): WithholdingResult | { readonly blocked: readonly Warning[] } => {
  const bands = applicable(MONTHLY_WITHHOLDING_BRACKETS, periodDate);
  const nc = applicable(NATIONAL_CONTRIBUTION_MONTHLY, periodDate);

  if (bands === undefined || nc === undefined) {
    return {
      blocked: [
        {
          code: 'withholding_rule_missing',
          severity: 'blocking',
          en: `No verified withholding table in force on ${periodDate}; income tax not withheld.`,
          ar: `لا يوجد جدول اقتطاع موثق نافذ بتاريخ ${periodDate}؛ لم تُقتطع ضريبة الدخل.`,
        },
      ],
    };
  }
  if (exemptions.warnings.some((w) => w.severity === 'blocking'))
    return { blocked: exemptions.warnings };

  const monthlyExemption = exemptions.fullyExempt
    ? monthlyTaxablePayMinor
    : dividedRounded(exemptions.totalMinor, 12n);
  const excess = floorTo(monthlyTaxablePayMinor - monthlyExemption, DINAR);
  const tax = progressive(excess, bands.value);
  const ncAmount = threshold(excess, nc.value);

  const trace = withholdingTrace({
    pay: monthlyTaxablePayMinor,
    exemptions,
    monthlyExemption,
    excess,
    tax,
    ncAmount,
    bandsRuleId: bands.ruleId,
    nc,
  });

  return {
    monthlyExemptionMinor: monthlyExemption,
    excessMinor: excess,
    incomeTax: tax,
    nationalContributionMinor: ncAmount,
    trace,
    warnings: exemptions.warnings,
    ruleIds: [
      bands.ruleId,
      nc.ruleId,
      ...(exemptions.ruleId === undefined ? [] : [exemptions.ruleId]),
    ],
  };
};

interface WithholdingFigures {
  readonly pay: bigint;
  readonly exemptions: ExemptionResult;
  readonly monthlyExemption: bigint;
  readonly excess: bigint;
  readonly tax: ProgressiveResult;
  readonly ncAmount: bigint;
  readonly bandsRuleId: string;
  readonly nc: Rule<Threshold>;
}

const withholdingTrace = (f: WithholdingFigures): TraceStep[] => {
  const exempt = f.exemptions.fullyExempt;
  const trace: TraceStep[] = [
    {
      ruleId: f.exemptions.ruleId ?? f.bandsRuleId,
      article: 'Instructions Art. 3(أ)',
      en: exempt
        ? 'Income fully exempt (Law Art. 4)'
        : `Monthly exemption = JOD ${fmt(f.exemptions.totalMinor)} ÷ 12 = JOD ${fmt(f.monthlyExemption)}`,
      ar: exempt
        ? 'الدخل معفى بالكامل (المادة 4)'
        : `الإعفاء الشهري = ${fmt(f.exemptions.totalMinor)} ÷ 12 = ${fmt(f.monthlyExemption)} دينار`,
      amountMinor: f.monthlyExemption,
    },
    {
      ruleId: f.bandsRuleId,
      article: 'Instructions Art. 3(أ); Law Art. 11 (rounded down to the dinar)',
      en: `Taxable this month = JOD ${fmt(f.pay)} − ${fmt(f.monthlyExemption)}, rounded down = JOD ${fmt(f.excess)}`,
      ar: `الخاضع للضريبة هذا الشهر = ${fmt(f.pay)} − ${fmt(f.monthlyExemption)}، مقرباً لأدنى دينار = ${fmt(f.excess)} دينار`,
      amountMinor: f.excess,
    },
    ...sliceSteps(f.tax, f.bandsRuleId, 'Instructions Art. 3(أ)'),
  ];
  if (f.ncAmount > 0n) {
    trace.push({
      ruleId: f.nc.ruleId,
      article: 'Instructions Art. 3(أ); Law Art. 11',
      en: `National contribution = 1% × (JOD ${fmt(f.excess)} − ${fmt(f.nc.value.aboveMinor)}) = JOD ${fmt(f.ncAmount)}`,
      ar: `المساهمة الوطنية = 1% × (${fmt(f.excess)} − ${fmt(f.nc.value.aboveMinor)}) = ${fmt(f.ncAmount)} دينار`,
      amountMinor: f.ncAmount,
    });
  }
  return trace;
};

export interface AnnualLiability {
  readonly grossTaxableIncomeMinor: bigint;
  readonly exemptionsMinor: bigint;
  readonly taxableIncomeMinor: bigint;
  readonly incomeTax: ProgressiveResult;
  readonly nationalContributionMinor: bigint;
  readonly totalMinor: bigint;
  readonly trace: readonly TraceStep[];
}

/**
 * The annual liability under Article 11: what the annual return assesses, against which the
 * year's withholding is credited (Law Art. 12). Used for reconciliation and for the worked
 * examples; it is not what the employer deducts each month.
 */
export const annualLiability = (
  annualIncomeMinor: bigint,
  exemptions: ExemptionResult,
  taxYear: number,
): AnnualLiability | undefined => {
  const date = `${taxYear}-07-01`;
  const bands = applicable(ANNUAL_BRACKETS, date);
  const nc = applicable(NATIONAL_CONTRIBUTION_ANNUAL, date);
  if (bands === undefined || nc === undefined) return undefined;

  const exempt = exemptions.fullyExempt ? annualIncomeMinor : exemptions.totalMinor;
  const taxable = floorTo(annualIncomeMinor - exempt, DINAR);
  const tax = progressive(taxable, bands.value);
  const ncAmount = threshold(taxable, nc.value);

  return {
    grossTaxableIncomeMinor: annualIncomeMinor,
    exemptionsMinor: minOf(exempt, annualIncomeMinor),
    taxableIncomeMinor: taxable,
    incomeTax: tax,
    nationalContributionMinor: ncAmount,
    totalMinor: tax.taxMinor + ncAmount,
    trace: [
      {
        ruleId: bands.ruleId,
        article: 'Law Art. 2 (taxable income), Art. 9, Art. 11',
        en: `Taxable income = JOD ${fmt(annualIncomeMinor)} − ${fmt(exempt)}, rounded down = JOD ${fmt(taxable)}`,
        ar: `الدخل الخاضع للضريبة = ${fmt(annualIncomeMinor)} − ${fmt(exempt)}، مقرباً لأدنى دينار = ${fmt(taxable)} دينار`,
        amountMinor: taxable,
      },
      ...sliceSteps(tax, bands.ruleId, 'Law Art. 11'),
    ],
  };
};

const sliceSteps = (result: ProgressiveResult, ruleId: string, article: string): TraceStep[] =>
  result.slices.map((slice) => ({
    ruleId,
    article,
    en: `${formatRate(slice.basisPoints)} × (JOD ${fmt(slice.toMinor)} − ${fmt(slice.fromMinor)}) = JOD ${fmt(slice.taxMinor)}`,
    ar: `${formatRate(slice.basisPoints)} × (${fmt(slice.toMinor)} − ${fmt(slice.fromMinor)}) = ${fmt(slice.taxMinor)} دينار`,
    amountMinor: slice.taxMinor,
  }));

const applicable = <T>(rules: readonly Rule<T>[], date: string): Rule<T> | undefined => {
  const rule = ruleInForce(rules, date);
  return rule !== undefined && isApplicable(rule.status) ? rule : undefined;
};

/** End-of-service gratuity is taxed outside the monthly table; exported for the specification. */
export const END_OF_SERVICE_EXEMPT_FROM_2015_MINOR = JOD(15_000);
