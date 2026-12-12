import { formatMinor, sumOf } from '../core/money.js';
import type { TraceStep, Warning } from '../core/trace.js';

import { classifyComponent } from './components.js';
import type { JordanEmployeeProfile } from './profile.js';

const fmt = (minor: bigint): string => formatMinor(minor, 3);

/** One recurring component at its full monthly amount, and the date its amount took effect. */
export interface WageComponent {
  readonly componentCode: string;
  readonly payrollTreatmentCode: string;
  readonly fullMonthAmountMinor: bigint;
  readonly effectiveFrom?: string;
}

export interface SscWageInput {
  readonly periodStart: string;
  readonly recurring: readonly WageComponent[];
  readonly profile: JordanEmployeeProfile;
  /** The employment's first day, when known: a joiner's SSC wage is the joining month's. */
  readonly employmentStart?: string;
  /** Extra monthly salaries a year the company pays (13th, 14th); 0 or absent for none. */
  readonly extraSalariesPerYear?: number;
}

export interface SscWage {
  readonly wageMinor: bigint;
  /** Where the wage came from, leading the Social Security trace. */
  readonly steps: readonly TraceStep[];
}

const CAR_USE = 'jo.car_use';

/**
 * The wage Social Security contributions are taken on for this month (Coverage Bylaw 14/2015).
 *
 * 1. **The wage reported for this year**, when HR recorded one (Art. 14(أ)-(ب): the January wage
 *    for the whole year, or the joining month's for someone who joined later). Never another
 *    year's: a 2026 figure carried into 2027 was the audit's N-6.
 * 2. Otherwise **derived** from the fixed components. That equals the January wage only if no
 *    component changed since January (or since the joining month), so a change is flagged for
 *    review and HR is asked to record the year's wage.
 * 3. A payment for using a car counts as what SSC counts for it (Art. 11(B)): the peers' transport
 *    allowance or the amount SSC set, recorded on the profile. Without it the employee is held.
 *
 * The minimum-wage floor and the ceiling are applied after this, in `socialSecurity`.
 */
export const sscWageOf = (input: SscWageInput, warnings: Warning[]): SscWage => {
  const year = Number(input.periodStart.slice(0, 4));
  const ssc = input.profile.ssc;
  const reported = ssc.contributionWages?.find((entry) => entry.year === year);

  if (reported !== undefined) {
    return {
      wageMinor: reported.wageMinor,
      steps: [
        {
          ruleId: 'JO-SSC-030',
          article: 'Coverage Bylaw Art. 14',
          en: `Wage reported to Social Security for ${year} (the January wage, or the joining month's): JOD ${fmt(reported.wageMinor)}`,
          ar: `الأجر المصرح به للضمان لعام ${year} (أجر كانون الثاني أو شهر الالتحاق): ${fmt(reported.wageMinor)} دينار`,
          amountMinor: reported.wageMinor,
        },
      ],
    };
  }

  if (ssc.reportedContributionWageMinor !== undefined) warnings.push(undatedWage(year));
  return derived(input, year, warnings);
};

const derived = (input: SscWageInput, year: number, warnings: Warning[]): SscWage => {
  const parts = input.recurring
    .map((line) => ({ cls: classifyComponent(line.payrollTreatmentCode), line }))
    .filter((part) => part.cls.ssc !== 'excluded');
  const carUse = parts.filter((part) => part.line.payrollTreatmentCode === CAR_USE);
  const others = parts.filter((part) => part.line.payrollTreatmentCode !== CAR_USE);
  const steps: TraceStep[] = [];

  if (others.some((part) => part.cls.ssc === 'unconfirmed')) warnings.push(UNCONFIRMED);

  let carUseMinor = 0n;
  if (carUse.length > 0) {
    const counted = input.profile.ssc.carUseSscAmountMinor;
    if (counted === undefined) warnings.push(CAR_USE_MISSING);
    else {
      carUseMinor = counted;
      steps.push({
        ruleId: 'JO-SSC-011',
        article: 'Coverage Bylaw Art. 11(B)',
        en: `Car use counted as JOD ${fmt(counted)} (the peers' transport allowance, or the amount SSC set), not the JOD ${fmt(sumOf(carUse.map((part) => part.line.fullMonthAmountMinor)))} paid`,
        ar: `يُحتسب استخدام السيارة بمبلغ ${fmt(counted)} دينار (بدل المواصلات للنظراء أو ما حددته المؤسسة)، لا بمبلغ ${fmt(sumOf(carUse.map((part) => part.line.fullMonthAmountMinor)))} دينار المدفوع`,
        amountMinor: counted,
      });
    }
  }

  const extra = extraSalaryShare(input, others);
  if (extra !== undefined) steps.push(extra.step);
  const wage =
    sumOf(others.map((part) => part.line.fullMonthAmountMinor)) +
    carUseMinor +
    (extra?.amountMinor ?? 0n);
  const since = referenceDate(input, year);
  // By month: an amount that took effect within the reference month is that month's wage.
  const changed = others.some(
    (part) =>
      part.line.effectiveFrom !== undefined &&
      part.line.effectiveFrom.slice(0, 7) > since.slice(0, 7),
  );
  warnings.push(changed ? changedSinceJanuary(year) : DERIVED);
  steps.unshift({
    ruleId: 'JO-SSC-030',
    article: 'Coverage Bylaw Art. 14',
    en: `No wage recorded for ${year}: worked out from this month's fixed pay, JOD ${fmt(wage)}`,
    ar: `لا يوجد أجر مسجل لعام ${year}: احتُسب من الراتب الثابت لهذا الشهر، ${fmt(wage)} دينار`,
    amountMinor: wage,
  });
  return { wageMinor: wage, steps };
};

/**
 * A 13th (or 14th...) salary spread over the year (owner, 12 Dec 2026; ADR-0100): the company's
 * accountant reports basic × (12 + extra) / 12 as the monthly wage, so each month carries a twelfth
 * of every extra salary. Taken on the basic salary only, rounded half-up to the fils.
 */
const extraSalaryShare = (
  input: SscWageInput,
  parts: readonly { readonly cls: { readonly code: string }; readonly line: WageComponent }[],
): { readonly amountMinor: bigint; readonly step: TraceStep } | undefined => {
  const extra = input.extraSalariesPerYear ?? 0;
  if (extra <= 0) return undefined;
  const basic = sumOf(
    parts
      .filter((part) => part.cls.code === 'jo.basic')
      .map((part) => part.line.fullMonthAmountMinor),
  );
  if (basic === 0n) return undefined;
  const numerator = basic * BigInt(extra);
  const amountMinor = (numerator * 2n + 12n) / 24n;
  return {
    amountMinor,
    step: {
      ruleId: 'JO-SSC-034',
      article: 'Coverage Bylaw Art. 14 (company practice, ADR-0100)',
      en: `${extra} extra salary(ies) a year spread over 12 months: JOD ${fmt(basic)} × ${extra} ÷ 12 = JOD ${fmt(amountMinor)}`,
      ar: `${extra} راتب إضافي سنوياً موزع على 12 شهراً: ${fmt(basic)} × ${extra} ÷ 12 = ${fmt(amountMinor)} دينار`,
      amountMinor,
    },
  };
};

/** The first day of January, or of the joining month for someone who joined this year. */
const referenceDate = (input: SscWageInput, year: number): string => {
  const january = `${year}-01-01`;
  const start = input.employmentStart;
  if (start === undefined || start < january) return january;
  return `${start.slice(0, 7)}-01`;
};

const UNCONFIRMED: Warning = {
  code: 'ssc_treatment_unconfirmed',
  severity: 'review',
  en: 'A component with an unconfirmed Social Security treatment was included in the contribution wage. Classify it.',
  ar: 'أُدرج بند غير مؤكد المعاملة في الأجر الخاضع للضمان. يرجى تصنيفه.',
};

const DERIVED: Warning = {
  code: 'ssc_wage_derived',
  severity: 'info',
  en: 'Contribution wage worked out from the fixed pay, which has not changed since January (Bylaw Art. 14).',
  ar: 'احتُسب الأجر الخاضع للضمان من الراتب الثابت، ولم يتغير منذ كانون الثاني (النظام، المادة 14).',
};

const CAR_USE_MISSING: Warning = {
  code: 'ssc_car_use_amount_missing',
  severity: 'blocking',
  en: "This employee is paid for using a car for work. Social Security counts the same-grade peers' transport allowance instead (or the amount SSC set, at most 5% of the wage, Coverage Bylaw Art. 11(B)). Record that amount on the employee's payroll profile.",
  ar: 'يُدفع لهذا الموظف بدل استخدام سيارة لأغراض العمل. يحتسب الضمان بدلاً منه بدل المواصلات النقدي للنظراء في الدرجة نفسها (أو ما تحدده المؤسسة بحد أقصى 5% من الأجر، نظام الشمول المادة 11/ب). سجّل هذا المبلغ في ملف الرواتب للموظف.',
};

const changedSinceJanuary = (year: number): Warning => ({
  code: 'ssc_wage_changed_since_january',
  severity: 'review',
  en: `Fixed pay changed after January ${year}, but Social Security keeps the January wage (or the joining month's) for the whole year (Coverage Bylaw Art. 14). This month's pay was used. Record the wage reported to SSC for ${year} on the payroll profile.`,
  ar: `تغيّر الراتب الثابت بعد كانون الثاني ${year}، لكن الضمان يعتمد أجر كانون الثاني (أو شهر الالتحاق) للسنة كاملة (نظام الشمول، المادة 14). استُخدم راتب هذا الشهر. سجّل الأجر المصرح به للضمان لعام ${year} في ملف الرواتب.`,
});

const undatedWage = (year: number): Warning => ({
  code: 'ssc_reported_wage_no_year',
  severity: 'review',
  en: `A Social Security wage was recorded without a year, so it was not used (it would have carried into every later year). Record the wage reported to SSC for ${year} on the payroll profile.`,
  ar: `سُجّل أجر للضمان بدون سنة، فلم يُستخدم (كان سيُنقل إلى كل السنوات اللاحقة). سجّل الأجر المصرح به للضمان لعام ${year} في ملف الرواتب.`,
});
