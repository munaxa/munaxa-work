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
  NATIONAL_CONTRIBUTION_ANNUAL,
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
  /** Pay above one twelfth of the exemptions (never below zero). */
  readonly excessMinor: bigint;
  /** This month's pay × 12 − the year's exemptions, to the fils (Law Art. 11). */
  readonly annualTaxableMinor: bigint;
  /** The Article 11 brackets over `annualTaxableMinor`: the year's tax before it is split by 12. */
  readonly annualIncomeTax: ProgressiveResult;
  /** This month's withholding: `taxMinor` is one twelfth of the year's tax, rounded to the fils. */
  readonly incomeTax: ProgressiveResult;
  readonly nationalContributionMinor: bigint;
  readonly trace: readonly TraceStep[];
  readonly warnings: readonly Warning[];
  readonly ruleIds: readonly string[];
}

/**
 * Monthly employer withholding, the way Jordanian payroll accountants work it out (owner decision
 * 12 Dec 2026, ADR-0100): this month's taxable pay is treated as the pay for a whole year, the
 * year's exemptions come off, the Article 11 annual brackets apply, and one twelfth is withheld.
 *
 * It is still a month's calculation (Instructions No. 2 of 2019, Article 3(أ): what is paid this
 * month, a bonus added to its month), so it is not cumulative. The only change from the
 * instruction's own monthly table (`MONTHLY_WITHHOLDING_BRACKETS`, JOD 416 steps) is that the bands
 * are the law's exact twelfths (5,000 ÷ 12 = 416.667), so twelve equal months withhold exactly the
 * annual liability instead of a few fils more. The national contribution is the annual 1% above
 * JOD 200,000, also split by 12.
 */
export const monthlyWithholding = (
  monthlyTaxablePayMinor: bigint,
  exemptions: ExemptionResult,
  periodDate: string,
): WithholdingResult | { readonly blocked: readonly Warning[] } => {
  const bands = applicable(ANNUAL_BRACKETS, periodDate);
  const nc = applicable(NATIONAL_CONTRIBUTION_ANNUAL, periodDate);

  if (bands === undefined || nc === undefined) {
    return {
      blocked: [
        {
          code: 'withholding_rule_missing',
          severity: 'blocking',
          en: `No verified income tax brackets in force on ${periodDate}; income tax not withheld.`,
          ar: `لا توجد شرائح ضريبة دخل موثقة نافذة بتاريخ ${periodDate}؛ لم تُقتطع ضريبة الدخل.`,
        },
      ],
    };
  }
  if (exemptions.warnings.some((w) => w.severity === 'blocking'))
    return { blocked: exemptions.warnings };

  const annualPay = monthlyTaxablePayMinor * 12n;
  const annualExemption = exemptions.fullyExempt ? annualPay : exemptions.totalMinor;
  const monthlyExemption = exemptions.fullyExempt
    ? monthlyTaxablePayMinor
    : dividedRounded(exemptions.totalMinor, 12n);
  // Not rounded to the dinar: the accountant's payslips keep the fils (12 Dec 2026, ADR-0100).
  const annualTaxable = maxOf(0n, annualPay - annualExemption);
  const annualTax = progressive(annualTaxable, bands.value);
  const monthlyTax = dividedRounded(annualTax.taxMinor, 12n);
  const ncAmount = dividedRounded(threshold(annualTaxable, nc.value), 12n);
  const excess = maxOf(0n, monthlyTaxablePayMinor - monthlyExemption);

  const trace = withholdingTrace({
    pay: monthlyTaxablePayMinor,
    exemptions,
    annualExemption,
    monthlyExemption,
    annualTaxable,
    annualTax,
    monthlyTax,
    ncAmount,
    bandsRuleId: bands.ruleId,
    nc,
  });

  return {
    monthlyExemptionMinor: monthlyExemption,
    excessMinor: excess,
    annualTaxableMinor: annualTaxable,
    annualIncomeTax: annualTax,
    incomeTax: { baseMinor: excess, slices: [], taxMinor: monthlyTax },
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
  readonly annualExemption: bigint;
  readonly monthlyExemption: bigint;
  readonly annualTaxable: bigint;
  readonly annualTax: ProgressiveResult;
  readonly monthlyTax: bigint;
  readonly ncAmount: bigint;
  readonly bandsRuleId: string;
  readonly nc: Rule<Threshold>;
}

const withholdingTrace = (f: WithholdingFigures): TraceStep[] => {
  const exempt = f.exemptions.fullyExempt;
  const trace: TraceStep[] = [
    {
      ruleId: f.exemptions.ruleId ?? f.bandsRuleId,
      article: 'Law Art. 9; Instructions Art. 3(أ)',
      en: exempt
        ? 'Income fully exempt (Law Art. 4)'
        : `Exemptions for the year = JOD ${fmt(f.exemptions.totalMinor)} (JOD ${fmt(f.monthlyExemption)} a month)`,
      ar: exempt
        ? 'الدخل معفى بالكامل (المادة 4)'
        : `إعفاءات السنة = ${fmt(f.exemptions.totalMinor)} دينار (${fmt(f.monthlyExemption)} دينار شهرياً)`,
      amountMinor: f.monthlyExemption,
    },
    {
      ruleId: f.bandsRuleId,
      article: 'Law Art. 11',
      en: `Taxable for the year = JOD ${fmt(f.pay)} × 12 − ${fmt(f.annualExemption)} = JOD ${fmt(f.annualTaxable)}`,
      ar: `الخاضع للضريبة للسنة = ${fmt(f.pay)} × 12 − ${fmt(f.annualExemption)} = ${fmt(f.annualTaxable)} دينار`,
      amountMinor: f.annualTaxable,
    },
    ...sliceSteps(f.annualTax, f.bandsRuleId, 'Law Art. 11'),
    {
      ruleId: f.bandsRuleId,
      article: 'Instructions Art. 3(أ)',
      en: `Income tax this month = JOD ${fmt(f.annualTax.taxMinor)} ÷ 12 = JOD ${fmt(f.monthlyTax)}`,
      ar: `ضريبة الدخل لهذا الشهر = ${fmt(f.annualTax.taxMinor)} ÷ 12 = ${fmt(f.monthlyTax)} دينار`,
      amountMinor: f.monthlyTax,
    },
  ];
  if (f.ncAmount > 0n) {
    trace.push({
      ruleId: f.nc.ruleId,
      article: 'Law Art. 11',
      en: `National contribution = 1% × (JOD ${fmt(f.annualTaxable)} − ${fmt(f.nc.value.aboveMinor)}) ÷ 12 = JOD ${fmt(f.ncAmount)}`,
      ar: `المساهمة الوطنية = 1% × (${fmt(f.annualTaxable)} − ${fmt(f.nc.value.aboveMinor)}) ÷ 12 = ${fmt(f.ncAmount)} دينار`,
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
