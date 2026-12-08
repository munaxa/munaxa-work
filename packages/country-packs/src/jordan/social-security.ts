import { formatMinor, formatRate, minOf, percentOf } from '../core/money.js';
import { isApplicable, ruleInForce, type Rule } from '../core/rules.js';
import type { TraceStep, Warning } from '../core/trace.js';

import type { JordanEmployeeProfile } from './profile.js';
import {
  SSC_CEILINGS,
  SSC_HAZARDOUS_SURCHARGE,
  SSC_LEGACY_CEILING,
  SSC_SCHEMES,
  type SscBranchRates,
  type SscScheme,
} from './rules.js';

const fmt = (minor: bigint): string => formatMinor(minor, 3);

export interface SscResult {
  readonly category: string;
  readonly wageMinor: bigint;
  readonly ceilingMinor: bigint;
  readonly contributionWageMinor: bigint;
  readonly employeeRateBasisPoints: bigint;
  readonly employerRateBasisPoints: bigint;
  readonly employeeMinor: bigint;
  /** Paid by the employer on top of the salary. Never deducted from the employee. */
  readonly employerMinor: bigint;
  readonly rates: SscBranchRates;
  readonly hazardousSurchargeBasisPoints: bigint;
  readonly trace: readonly TraceStep[];
  readonly warnings: readonly Warning[];
  readonly ruleIds: readonly string[];
}

export interface SscBlocked {
  readonly blocked: readonly Warning[];
}

export type SscOutcome = SscResult | SscBlocked;

const blocked = (code: string, en: string, ar: string): SscBlocked => ({
  blocked: [{ code, severity: 'blocking', en, ar }],
});

/**
 * Social Security contributions for one month.
 *
 * The order is the law's, not `gross × 7.5%`: first the **category** decides the scheme (or that
 * the person is outside SSC), then the **contribution wage** is taken (the January wage, Bylaw
 * Art. 14; a fraction of a month counts as a month, Law Art. 21(D)), then it is **capped** at the
 * ceiling in force, and only then are the employee and employer rates applied — separately,
 * because the employer's share is a cost and not a deduction.
 */
export const socialSecurity = (
  wageMinor: bigint,
  profile: JordanEmployeeProfile,
  periodDate: string,
): SscOutcome => {
  const scheme = ruleInForce(
    SSC_SCHEMES.filter((rule) => rule.value.category === profile.ssc.category),
    periodDate,
  );

  if (scheme === undefined || !isApplicable(scheme.status)) {
    return blocked(
      'ssc_category_unverified',
      `Social Security category "${profile.ssc.category}" has no verified rule on ${periodDate}; no SSC line produced. Calculate it manually and confirm with SSC.`,
      `فئة الضمان "${profile.ssc.category}" ليس لها قاعدة موثقة بتاريخ ${periodDate}؛ لم يُحتسب الضمان. يُحتسب يدوياً ويُؤكد مع المؤسسة.`,
    );
  }
  if (!scheme.value.contributes) return outsideSsc(scheme, wageMinor);
  if (profile.ssc.grandfathered2009Ceiling === true) {
    return blocked(
      'ssc_grandfathered_ceiling_unverified',
      `${SSC_LEGACY_CEILING.name}: the current amount is not published in any source read; no SSC line produced.`,
      'سقف الأجر المحفوظ للمؤمن عليهم قبل 15/10/2009: القيمة الحالية غير منشورة في المصادر؛ لم يُحتسب الضمان.',
    );
  }

  const ceiling = ruleInForce(SSC_CEILINGS, periodDate);
  if (ceiling === undefined || !(ceiling.provisional === true || isApplicable(ceiling.status))) {
    const year = periodDate.slice(0, 4);
    return blocked(
      'ssc_ceiling_missing',
      `No verified Social Security wage ceiling for ${year}; add the year's rule before running payroll.`,
      `لا يوجد سقف أجر موثق للضمان لعام ${year}؛ يجب إضافة قاعدة السنة قبل تشغيل الرواتب.`,
    );
  }

  return contributions(
    wageMinor,
    scheme,
    ceiling,
    hazardousSurcharge(profile, periodDate),
    periodDate,
  );
};

const hazardousSurcharge = (
  profile: JordanEmployeeProfile,
  periodDate: string,
): Rule<bigint> | undefined => {
  if (profile.ssc.hazardousOccupation !== true) return undefined;
  const rule = ruleInForce(SSC_HAZARDOUS_SURCHARGE, periodDate);
  return rule !== undefined && isApplicable(rule.status) ? rule : undefined;
};

interface OutsideTrace {
  readonly article: string;
  readonly en: string;
  readonly ar: string;
}

const RETIREMENT_TRACE: OutsideTrace = {
  article: 'Law Art. 4(B)(1)',
  en: 'Subject to the Civil or Military Retirement Law: outside Social Security, no contribution.',
  ar: 'خاضع لقانون التقاعد المدني أو العسكري: خارج الضمان الاجتماعي، لا اشتراك.',
};

const OUTSIDE_TRACE: Readonly<Record<string, OutsideTrace>> = {
  outside_ssc_other: {
    article: 'Law Art. 4(B)(2)-(3)',
    en: 'Outside the Social Security Law (foreign mission staff or work under 16 days a month): no contribution.',
    ar: 'خارج قانون الضمان الاجتماعي (موظفو البعثات الأجنبية أو عمل أقل من 16 يوماً في الشهر): لا اشتراك.',
  },
};

/** HR states this category; every payslip asks for it to be checked (owner rule: never assume). */
const OUTSIDE_CHECK: Warning = {
  code: 'outside_ssc_check',
  severity: 'review',
  en: 'No Social Security deducted: the person is recorded as outside the Social Security Law (Art. 4(B)). Check the evidence on file.',
  ar: 'لم يُقتطع الضمان: الشخص مسجل خارج قانون الضمان الاجتماعي (م4/ب). تحقق من الإثبات في الملف.',
};

const outsideSsc = (scheme: Rule<SscScheme>, wageMinor: bigint): SscResult => {
  const trace = OUTSIDE_TRACE[scheme.value.category] ?? RETIREMENT_TRACE;
  return {
    category: scheme.value.category,
    wageMinor,
    ceilingMinor: 0n,
    contributionWageMinor: 0n,
    employeeRateBasisPoints: 0n,
    employerRateBasisPoints: 0n,
    employeeMinor: 0n,
    employerMinor: 0n,
    rates: scheme.value.rates,
    hazardousSurchargeBasisPoints: 0n,
    trace: [{ ruleId: scheme.ruleId, ...trace, amountMinor: 0n }],
    warnings: scheme.value.category === 'outside_ssc_other' ? [OUTSIDE_CHECK] : [],
    ruleIds: [scheme.ruleId],
  };
};

const contributions = (
  wageMinor: bigint,
  scheme: Rule<SscScheme>,
  ceiling: Rule<bigint>,
  hazardous: Rule<bigint> | undefined,
  periodDate: string,
): SscResult => {
  const rates = scheme.value.rates;
  const surcharge = hazardous?.value ?? 0n;
  const employeeRate = rates.employeeOldAgeDisabilityDeath + rates.employeeUnemployment;
  const employerRate =
    rates.employerOldAgeDisabilityDeath +
    rates.employerWorkInjury +
    rates.employerMaternity +
    rates.employerUnemployment +
    surcharge;
  const contributionWage = minOf(wageMinor, ceiling.value);
  const employee = percentOf(contributionWage, employeeRate);
  const employer = percentOf(contributionWage, employerRate);
  const year = periodDate.slice(0, 4);

  return {
    category: scheme.value.category,
    wageMinor,
    ceilingMinor: ceiling.value,
    contributionWageMinor: contributionWage,
    employeeRateBasisPoints: employeeRate,
    employerRateBasisPoints: employerRate,
    employeeMinor: employee,
    employerMinor: employer,
    rates,
    hazardousSurchargeBasisPoints: surcharge,
    trace: [
      wageStep(ceiling, wageMinor, contributionWage, year),
      employeeStep(scheme, employeeRate, contributionWage, employee),
      employerStep(scheme, employerRate, surcharge, contributionWage, employer),
    ],
    warnings: ceiling.status === 'verified' ? [] : [ceilingWarning(ceiling)],
    ruleIds: [
      scheme.ruleId,
      ceiling.ruleId,
      ...(hazardous === undefined ? [] : [hazardous.ruleId]),
    ],
  };
};

const wageStep = (
  ceiling: Rule<bigint>,
  wage: bigint,
  contributionWage: bigint,
  year: string,
): TraceStep => {
  const capped = contributionWage < wage;
  return {
    ruleId: ceiling.ruleId,
    article: 'Law Art. 20; Bylaw Art. 14',
    en: capped
      ? `Contribution wage = JOD ${fmt(wage)}, capped at the ${year} ceiling JOD ${fmt(ceiling.value)}`
      : `Contribution wage = JOD ${fmt(contributionWage)} (below the ceiling JOD ${fmt(ceiling.value)})`,
    ar: capped
      ? `الأجر الخاضع للاقتطاع = ${fmt(wage)} دينار، بحده الأعلى لعام ${year} وهو ${fmt(ceiling.value)} دينار`
      : `الأجر الخاضع للاقتطاع = ${fmt(contributionWage)} دينار (دون الحد الأعلى ${fmt(ceiling.value)} دينار)`,
    amountMinor: contributionWage,
  };
};

const employeeStep = (
  scheme: Rule<SscScheme>,
  rate: bigint,
  wage: bigint,
  amount: bigint,
): TraceStep => {
  const r = scheme.value.rates;
  return {
    ruleId: scheme.ruleId,
    article: 'Law Arts. 48(B), 59(A)(2) or 71',
    en: `Employee share ${formatRate(rate)} (old age, disability and death ${formatRate(r.employeeOldAgeDisabilityDeath)} + unemployment ${formatRate(r.employeeUnemployment)}) × JOD ${fmt(wage)} = JOD ${fmt(amount)}`,
    ar: `حصة المؤمن عليه ${formatRate(rate)} (شيخوخة وعجز ووفاة ${formatRate(r.employeeOldAgeDisabilityDeath)} + تعطل ${formatRate(r.employeeUnemployment)}) × ${fmt(wage)} = ${fmt(amount)} دينار`,
    amountMinor: amount,
  };
};

const employerStep = (
  scheme: Rule<SscScheme>,
  rate: bigint,
  surcharge: bigint,
  wage: bigint,
  amount: bigint,
): TraceStep => {
  const r = scheme.value.rates;
  const extraEn = surcharge > 0n ? ` + hazardous ${formatRate(surcharge)}` : '';
  const extraAr = surcharge > 0n ? ` + مهن خطرة ${formatRate(surcharge)}` : '';
  return {
    ruleId: scheme.ruleId,
    article: 'Law Arts. 24(A), 42(1), 48(A), 59(A)(1) or 71',
    en: `Employer share ${formatRate(rate)} (old age ${formatRate(r.employerOldAgeDisabilityDeath)} + work injury ${formatRate(r.employerWorkInjury)} + maternity ${formatRate(r.employerMaternity)} + unemployment ${formatRate(r.employerUnemployment)}${extraEn}) × JOD ${fmt(wage)} = JOD ${fmt(amount)}, paid by the employer, not deducted`,
    ar: `حصة صاحب العمل ${formatRate(rate)} (شيخوخة ${formatRate(r.employerOldAgeDisabilityDeath)} + إصابات عمل ${formatRate(r.employerWorkInjury)} + أمومة ${formatRate(r.employerMaternity)} + تعطل ${formatRate(r.employerUnemployment)}${extraAr}) × ${fmt(wage)} = ${fmt(amount)} دينار، يدفعها صاحب العمل ولا تُقتطع من الراتب`,
    amountMinor: amount,
  };
};

const ceilingWarning = (ceiling: Rule<bigint>): Warning =>
  ceiling.provisional === true ? provisionalCeiling(ceiling) : corroboratedCeiling(ceiling);

/** Every line under a stand-in ceiling is flagged for review, so nobody mistakes it for the law. */
const provisionalCeiling = (ceiling: Rule<bigint>): Warning => ({
  code: 'ssc_ceiling_provisional',
  severity: 'review',
  en: `This year's Social Security ceiling is not published yet; last year's JOD ${fmt(ceiling.value)} is used until it is. Check people paid above it once SSC announces the figure.`,
  ar: `سقف أجر الضمان لهذا العام لم يُنشر بعد؛ يُستخدم سقف العام الماضي ${fmt(ceiling.value)} دينار إلى أن يُعلن. يرجى مراجعة من تزيد أجورهم عنه بعد إعلان المؤسسة.`,
});

const corroboratedCeiling = (ceiling: Rule<bigint>): Warning => ({
  code: 'ssc_ceiling_corroborated',
  severity: 'info',
  en: `Ceiling JOD ${fmt(ceiling.value)} is from the SSC announcement; ${ceiling.notes}`,
  ar: `السقف ${fmt(ceiling.value)} دينار مأخوذ من إعلان مؤسسة الضمان؛ يرجى التأكيد مع المؤسسة.`,
});
