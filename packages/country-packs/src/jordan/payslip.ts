import { formatMinor, maxOf, sumOf } from '../core/money.js';
import type { TraceStep, Warning } from '../core/trace.js';

import { classifyComponent, isKnownComponent, type ComponentClass } from './components.js';
import { exemptionsFor, type ExemptionResult } from './exemptions.js';
import { minimumWageWarning } from './labour-rules.js';
import { monthlyWithholding, type WithholdingResult } from './income-tax.js';
import type { JordanEmployeeProfile } from './profile.js';
import { socialSecurity, type SscResult } from './social-security.js';

const fmt = (minor: bigint): string => formatMinor(minor, 3);

/** One amount paid this period, as the generic payroll produced it. */
export interface PaidComponent {
  readonly componentCode: string;
  readonly payrollTreatmentCode: string;
  readonly amountMinor: bigint;
}

/** One recurring component at its full monthly amount (before proration), for the SSC wage. */
export interface MonthlyComponent {
  readonly componentCode: string;
  readonly payrollTreatmentCode: string;
  readonly fullMonthAmountMinor: bigint;
}

export interface JordanPayslipInput {
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly paid: readonly PaidComponent[];
  /** Unpaid leave and similar reductions of pay already deducted by the generic payroll. */
  readonly payReductionsMinor: bigint;
  readonly recurring: readonly MonthlyComponent[];
  readonly profile: JordanEmployeeProfile;
  /** The pack worked out the tax on any end-of-service pay itself (service dates known). */
  readonly endOfServiceTaxed?: boolean;
}

export interface JordanPayslip {
  readonly grossMinor: bigint;
  readonly taxablePayMinor: bigint;
  readonly exemptions: ExemptionResult;
  readonly withholding?: WithholdingResult;
  readonly ssc?: SscResult;
  readonly employeeDeductionsMinor: bigint;
  readonly netMinor: bigint;
  /** Gross plus the employer's Social Security share: what the employee costs the employer. */
  readonly employerCostMinor: bigint;
  readonly classified: readonly (ComponentClass & { readonly amountMinor: bigint })[];
  readonly trace: readonly TraceStep[];
  readonly warnings: readonly Warning[];
  readonly ruleIds: readonly string[];
  readonly explanation: { readonly en: string; readonly ar: string };
}

/**
 * One Jordanian payslip: classification, Social Security, income tax, national contribution, net,
 * employer cost, the full trace and an explanation an employee can read in English or Arabic.
 *
 * Pure: everything it needs is in the input, so it can be replayed for any past period under the
 * rules that were in force then.
 */
export const calculateJordanPayslip = (input: JordanPayslipInput): JordanPayslip => {
  const warnings: Warning[] = [];
  const classified = input.paid.map((line) => ({
    ...classifyComponent(line.payrollTreatmentCode),
    amountMinor: line.amountMinor,
  }));
  unclassifiedWarnings(input, warnings);
  treatmentWarnings(classified, warnings, input.endOfServiceTaxed === true);
  const belowMinimum = minimumWageWarning(
    sumOf(input.recurring.map((component) => component.fullMonthAmountMinor)),
    input.periodEnd,
  );
  if (belowMinimum !== undefined) warnings.push(belowMinimum);

  const gross = sumOf(input.paid.map((line) => line.amountMinor));
  const taxableBeforeReductions = sumOf(
    classified
      .filter((line) => line.tax === 'taxable' || line.tax === 'unconfirmed')
      .map((line) => line.amountMinor),
  );
  const taxablePay = maxOf(0n, taxableBeforeReductions - input.payReductionsMinor);

  const exemptions = exemptionsFor(input.profile, Number(input.periodStart.slice(0, 4)));
  const withholding = settled(
    monthlyWithholding(taxablePay, exemptions, input.periodEnd),
    warnings,
  );
  const ssc = settled(
    socialSecurity(contributionWage(input, warnings), input.profile, input.periodEnd),
    warnings,
  );
  const payslip = assemble({
    input,
    gross,
    taxableBeforeReductions,
    taxablePay,
    exemptions,
    withholding,
    ssc,
    classified,
    warnings,
  });

  return { ...payslip, explanation: explain(payslip) };
};

interface Parts {
  readonly input: JordanPayslipInput;
  readonly gross: bigint;
  readonly taxableBeforeReductions: bigint;
  readonly taxablePay: bigint;
  readonly exemptions: ExemptionResult;
  readonly withholding: WithholdingResult | undefined;
  readonly ssc: SscResult | undefined;
  readonly classified: JordanPayslip['classified'];
  readonly warnings: readonly Warning[];
}

const assemble = (p: Parts): Omit<JordanPayslip, 'explanation'> => {
  const deductions = deductionsOf(p.ssc, p.withholding);
  const paid = p.gross - p.input.payReductionsMinor;
  return {
    grossMinor: p.gross,
    taxablePayMinor: p.taxablePay,
    exemptions: p.exemptions,
    ...(p.withholding === undefined ? {} : { withholding: p.withholding }),
    ...(p.ssc === undefined ? {} : { ssc: p.ssc }),
    employeeDeductionsMinor: deductions,
    netMinor: paid - deductions,
    employerCostMinor: paid + employerShare(p.ssc),
    classified: p.classified,
    trace: [
      taxablePayStep(p.taxableBeforeReductions, p.input.payReductionsMinor, p.taxablePay),
      ...traceOf(p.ssc),
      ...traceOf(p.withholding),
    ],
    warnings: p.warnings,
    ruleIds: [...new Set([...ruleIdsOf(p.ssc), ...ruleIdsOf(p.withholding)])],
  };
};

const employerShare = (ssc: SscResult | undefined): bigint => ssc?.employerMinor ?? 0n;
const traceOf = (
  part: { readonly trace: readonly TraceStep[] } | undefined,
): readonly TraceStep[] => part?.trace ?? [];
const ruleIdsOf = (part: { readonly ruleIds: readonly string[] } | undefined): readonly string[] =>
  part?.ruleIds ?? [];

/** A result, or its blocking warnings moved onto the payslip. */
const settled = <T extends { readonly warnings: readonly Warning[] }>(
  outcome: T | { readonly blocked: readonly Warning[] },
  warnings: Warning[],
): T | undefined => {
  if ('blocked' in outcome) {
    warnings.push(...outcome.blocked);
    return undefined;
  }
  warnings.push(...outcome.warnings);
  return outcome;
};

const deductionsOf = (
  ssc: SscResult | undefined,
  withholding: WithholdingResult | undefined,
): bigint =>
  (ssc?.employeeMinor ?? 0n) +
  (withholding?.incomeTax.taxMinor ?? 0n) +
  (withholding?.nationalContributionMinor ?? 0n);

const taxablePayStep = (before: bigint, reductions: bigint, taxable: bigint): TraceStep => ({
  ruleId: 'JO-CLASSIFY',
  article: 'Law Art. 2; Bylaw Arts. 10-11',
  en: `Taxable pay this month = JOD ${fmt(before)}${reductions > 0n ? ` − unpaid leave ${fmt(reductions)}` : ''} = JOD ${fmt(taxable)}`,
  ar: `الدخل الخاضع هذا الشهر = ${fmt(before)}${reductions > 0n ? ` − إجازة غير مدفوعة ${fmt(reductions)}` : ''} = ${fmt(taxable)} دينار`,
  amountMinor: taxable,
});

const treatmentWarnings = (
  classified: readonly ComponentClass[],
  warnings: Warning[],
  endOfServiceTaxed: boolean,
): void => {
  if (!endOfServiceTaxed && classified.some((line) => line.tax === 'end_of_service')) {
    warnings.push({
      code: 'end_of_service_manual',
      severity: 'blocking',
      en: 'End-of-service gratuity paid: it is taxed outside the monthly table (Law Art. 4; Instructions Art. 4, 9% after the service-period exemptions). Withhold it manually.',
      ar: 'صُرفت مكافأة نهاية الخدمة: تخضع لأحكام خاصة خارج الجدول الشهري (المادة 4؛ التعليمات المادة 4، 9% بعد الإعفاءات حسب فترات الخدمة). تُقتطع يدوياً.',
    });
  }
  if (classified.some((line) => line.tax === 'unconfirmed')) {
    warnings.push({
      code: 'tax_treatment_unconfirmed',
      severity: 'review',
      en: 'A component with an unconfirmed tax treatment (e.g. expense reimbursement) was taxed. Confirm with a tax adviser.',
      ar: 'بند غير مؤكد المعاملة الضريبية (مثل رد النفقات) أُخضع للضريبة. يرجى التأكيد مع مستشار ضريبي.',
    });
  }
};

/**
 * The SSC wage: the reported (January) wage if the employer recorded one; otherwise the full-month
 * amounts of recurring components that are part of the wage, with a warning that it was derived.
 */
const contributionWage = (input: JordanPayslipInput, warnings: Warning[]): bigint => {
  const reported = input.profile.ssc.reportedContributionWageMinor;
  if (reported !== undefined) return reported;

  const parts = input.recurring.map((line) => ({
    cls: classifyComponent(line.payrollTreatmentCode),
    line,
  }));
  if (parts.some((part) => part.cls.ssc === 'unconfirmed')) {
    warnings.push({
      code: 'ssc_treatment_unconfirmed',
      severity: 'review',
      en: 'A component with an unconfirmed Social Security treatment was included in the contribution wage. Classify it.',
      ar: 'أُدرج بند غير مؤكد المعاملة في الأجر الخاضع للضمان. يرجى تصنيفه.',
    });
  }
  warnings.push({
    code: 'ssc_wage_derived',
    severity: 'info',
    en: 'Contribution wage derived from this month’s fixed components. SSC uses the wage reported for January for the whole year (Bylaw Art. 14); record the reported wage to follow it exactly.',
    ar: 'اشتُق الأجر الخاضع للضمان من البنود الثابتة لهذا الشهر. تعتمد المؤسسة أجر شهر كانون الثاني للسنة كاملة (النظام، المادة 14)؛ يُرجى تسجيل الأجر المصرح به.',
  });
  return sumOf(
    parts
      .filter((part) => part.cls.ssc !== 'excluded')
      .map((part) => part.line.fullMonthAmountMinor),
  );
};

const unclassifiedWarnings = (input: JordanPayslipInput, warnings: Warning[]): void => {
  const unknown = [
    ...new Set(
      [...input.paid, ...input.recurring]
        .filter((line) => !isKnownComponent(line.payrollTreatmentCode))
        .map((line) => line.payrollTreatmentCode),
    ),
  ];
  if (unknown.length > 0) {
    warnings.push({
      code: 'component_unclassified',
      severity: 'review',
      en: `Unclassified payroll treatment ${unknown.join(', ')}: taxed and included in the SSC wage until classified.`,
      ar: `معاملة غير مصنفة ${unknown.join('، ')}: أُخضعت للضريبة وأُدرجت في أجر الضمان لحين تصنيفها.`,
    });
  }
};

/** The employee's explanation: actual formulas and amounts, employer share shown and not deducted. */
const explain = (p: Omit<JordanPayslip, 'explanation'>): { en: string; ar: string } => {
  const en: string[] = [`Gross salary: JOD ${fmt(p.grossMinor)}`];
  const ar: string[] = [`إجمالي الراتب: ${fmt(p.grossMinor)} دينار`];

  if (p.ssc !== undefined) {
    en.push('Social Security:', ...p.ssc.trace.map((step) => `  - ${step.en}`));
    ar.push('الضمان الاجتماعي:', ...p.ssc.trace.map((step) => `  - ${step.ar}`));
  } else {
    en.push('Social Security: not calculated (see warnings).');
    ar.push('الضمان الاجتماعي: لم يُحتسب (انظر التنبيهات).');
  }

  en.push(
    'Income tax:',
    ...p.exemptions.lines.map(
      (line) => `  - ${line.en}: JOD ${fmt(line.amountMinor)} per year (${line.article})`,
    ),
  );
  ar.push(
    'ضريبة الدخل:',
    ...p.exemptions.lines.map(
      (line) => `  - ${line.ar}: ${fmt(line.amountMinor)} دينار سنوياً (${line.article})`,
    ),
  );

  if (p.withholding !== undefined) {
    en.push(
      ...p.withholding.trace.map((step) => `  - ${step.en}`),
      `  - Income tax withheld this month: JOD ${fmt(p.withholding.incomeTax.taxMinor)}`,
    );
    ar.push(
      ...p.withholding.trace.map((step) => `  - ${step.ar}`),
      `  - ضريبة الدخل المقتطعة هذا الشهر: ${fmt(p.withholding.incomeTax.taxMinor)} دينار`,
    );
    if (p.withholding.nationalContributionMinor > 0n) {
      en.push(
        `  - National contribution withheld: JOD ${fmt(p.withholding.nationalContributionMinor)}`,
      );
      ar.push(
        `  - المساهمة الوطنية المقتطعة: ${fmt(p.withholding.nationalContributionMinor)} دينار`,
      );
    }
  } else {
    en.push('  - Income tax: not calculated (see warnings).');
    ar.push('  - ضريبة الدخل: لم تُحتسب (انظر التنبيهات).');
  }

  en.push(`Net salary: JOD ${fmt(p.netMinor)}`);
  ar.push(`صافي الراتب: ${fmt(p.netMinor)} دينار`);
  if (p.ssc !== undefined && p.ssc.employerMinor > 0n) {
    en.push(
      `The employer also pays JOD ${fmt(p.ssc.employerMinor)} to Social Security for you. It is not taken from your salary.`,
    );
    ar.push(
      `يدفع صاحب العمل أيضاً ${fmt(p.ssc.employerMinor)} دينار للضمان الاجتماعي عنك، ولا يُقتطع من راتبك.`,
    );
  }

  return { en: en.join('\n'), ar: ar.join('\n') };
};
