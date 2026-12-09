import { formatMinor } from '../core/money.js';
import { ruleInForce, type Rule } from '../core/rules.js';
import type { Warning } from '../core/trace.js';

import { JOD } from './income-tax-rules.js';

/**
 * Labour Law figures the pay run checks or uses (Labour Law No. 8 of 1996, Ministry of Labour).
 *
 * Read on 8 December 2026 from the Ministry of Labour's own pages; see `sources.ts`.
 */

export const MINIMUM_WAGES: readonly Rule<bigint>[] = [
  {
    ruleId: 'JO-LL-MINWAGE-2025',
    name: 'Minimum monthly wage, 2025 to 2027',
    legalCategory: 'labour_law',
    employeeCategory: 'Workers covered by the Labour Law, however the wage is paid',
    description: 'JOD 290 per month from 1 January 2025 to 31 December 2027.',
    formula: 'warn when the full monthly wage is below 290',
    effectiveFrom: '2025-01-01',
    effectiveTo: '2027-12-31',
    citations: [
      { sourceId: 'JO-MOL-MINWAGE-2025', article: 'Ministry of Labour announcement, 1/1/2025' },
      { sourceId: 'JO-LL', article: 'Article 52 (minimum wage set by the tripartite committee)' },
    ],
    status: 'verified',
    confidence: 'high',
    requiresDocumentation: false,
    configurable: false,
    notes:
      'A check, not a calculation: the run never raises a wage. Part-time contracts and groups with their own ' +
      'decision may differ, so a person below it is flagged for review rather than refused.',
    value: JOD(290),
  },
];

/** Labour Law Article 59: the least an overtime hour may be paid, in basis points of the usual wage. */
export const OVERTIME_RATES: readonly Rule<{
  readonly workDay: number;
  readonly restDay: number;
}>[] = [
  {
    ruleId: 'JO-LL-059',
    name: 'Overtime pay',
    legalCategory: 'labour_law',
    employeeCategory: 'Workers covered by the Labour Law',
    description:
      'At least 125% of the usual hourly wage on a working day; at least 150% on the weekly rest day or a religious or official holiday.',
    formula: 'overtime pay = hours × usual hourly wage × 125% (or 150%)',
    effectiveFrom: '2004-05-16',
    citations: [{ sourceId: 'JO-LL', article: 'Article 59(A)-(B)' }],
    status: 'verified',
    confidence: 'high',
    requiresDocumentation: false,
    configurable: true,
    notes:
      'These are minimums ("not less than"); a contract may pay more. The law does not define the hourly wage. ' +
      'The common practice, monthly wage ÷ 30 days ÷ 8 hours (Article 56: 8 hours a day), is used and shown on the line.',
    value: { workDay: 12_500, restDay: 15_000 },
  },
];

/**
 * Labour Law Article 56: ordinary working time, and what is not working time (attendance audit,
 * 9 Dec 2026). Attendance warns past these figures; it never refuses a punch, because Article 57
 * allows overtime by agreement and Article 59 prices it.
 */
export const WORKING_TIME: readonly Rule<{
  readonly dailyMinutes: number;
  readonly weeklyMinutes: number;
  /** Article 56: hours may be redistributed across the week, up to this many a day. */
  readonly redistributedDailyMaxMinutes: number;
  /** Article 56: meals and rest are not counted as working time. */
  readonly breaksAreWorkingTime: boolean;
  /** Article 60: the weekly rest day (0 = Sunday … 6 = Saturday). Friday unless agreed otherwise. */
  readonly weeklyRestDay: number;
}>[] = [
  {
    ruleId: 'JO-LL-056',
    name: 'Working hours',
    legalCategory: 'labour_law',
    employeeCategory: 'Workers covered by the Labour Law (Article 58 lists the exceptions)',
    description:
      'No more than 8 hours a day and 48 hours a week, meals and rest not counted. Hours may be spread so that no day exceeds 11 hours. Friday is the weekly rest day unless the nature of the work requires another.',
    formula: 'warn when a day exceeds 8 hours or a week exceeds 48 hours of worked time',
    effectiveFrom: '1996-05-16',
    citations: [
      { sourceId: 'JO-LL', article: 'Article 56' },
      { sourceId: 'JO-LL', article: 'Article 57 (overtime by agreement)' },
      { sourceId: 'JO-LL', article: 'Article 60 (weekly rest day)' },
    ],
    status: 'verified',
    confidence: 'high',
    requiresDocumentation: false,
    configurable: true,
    notes:
      'Article 58 excludes supervisory and managerial staff from these limits. Attendance applies them as warnings ' +
      '(daily_limit_exceeded, weekly_limit_exceeded) through the attendance policy, never as refusals.',
    value: {
      dailyMinutes: 480,
      weeklyMinutes: 2_880,
      redistributedDailyMaxMinutes: 660,
      breaksAreWorkingTime: false,
      weeklyRestDay: 5,
    },
  },
];

/**
 * What a Jordanian company's attendance policy should say, from `WORKING_TIME` in force on a date:
 * the figures to put in `attendance.define-policy`. Nothing applies them automatically; the policy is
 * the company's, and Article 58 staff may be on another.
 */
export const jordanAttendancePolicyFigures = (
  onDate: string,
):
  | {
      readonly dailyLimitMinutes: number;
      readonly weeklyLimitMinutes: number;
      readonly deductUnpunchedBreaks: boolean;
      readonly weekStartsOn: number;
    }
  | undefined => {
  const rule = ruleInForce(WORKING_TIME, onDate);

  if (rule === undefined) return undefined;
  return {
    dailyLimitMinutes: rule.value.dailyMinutes,
    weeklyLimitMinutes: rule.value.weeklyMinutes,
    deductUnpunchedBreaks: !rule.value.breaksAreWorkingTime,
    // The week runs from the day after the rest day.
    weekStartsOn: (rule.value.weeklyRestDay + 1) % 7,
  };
};

/** Labour Law Article 63: annual leave not taken is paid when the job ends. */
export const UNUSED_LEAVE_ON_LEAVING: readonly Rule<{ readonly daysPerMonth: number }>[] = [
  {
    ruleId: 'JO-LL-063',
    name: 'Untaken annual leave paid on leaving',
    legalCategory: 'labour_law',
    employeeCategory: 'Workers covered by the Labour Law',
    description:
      'When the job ends, the worker is paid for the annual leave days not taken (Article 61 gives annual leave with full pay).',
    formula: 'pay = untaken days × full monthly pay ÷ 30',
    effectiveFrom: '1996-05-16',
    citations: [
      { sourceId: 'JO-LL', article: 'Article 63' },
      { sourceId: 'JO-LL', article: 'Article 61 (annual leave with full pay)' },
    ],
    status: 'verified',
    confidence: 'high',
    requiresDocumentation: false,
    configurable: false,
    notes:
      'The law does not define a daily wage; monthly pay ÷ 30 is the common practice and is shown on the line. ' +
      "Days are the leave module's untaken balance of annual-type leave on the last day.",
    value: { daysPerMonth: 30 },
  },
];

export const END_OF_SERVICE_PAY: readonly Rule<{ readonly monthsPerYear: number }>[] = [
  {
    ruleId: 'JO-LL-032',
    name: 'End-of-service pay for workers outside Social Security',
    legalCategory: 'labour_law',
    employeeCategory: 'Workers under the Labour Law who are not subject to the Social Security Law',
    description:
      'When service ends for any reason, one month of the last wage for each year of actual service, and a proportional ' +
      'amount for part of a year.',
    formula: 'pay = last monthly wage × days of service ÷ 365',
    effectiveFrom: '1996-05-16',
    citations: [{ sourceId: 'JO-LL', article: 'Article 32 (as amended 16/05/2019)' }],
    status: 'verified',
    confidence: 'high',
    requiresDocumentation: false,
    configurable: false,
    notes:
      'Last wage = full fixed monthly pay for work on the last day. Where pay is wholly or partly commission or piece ' +
      'rate the law uses the monthly average of the last 12 months: HR checks this. Days of actual service exclude ' +
      'periods the person did not work; the line carries a review warning so HR confirms the days.',
    value: { monthsPerYear: 1 },
  },
];

/** A review warning when the full monthly wage is below the legal minimum in force. */
export const minimumWageWarning = (
  fullMonthWageMinor: bigint,
  periodEnd: string,
): Warning | undefined => {
  if (fullMonthWageMinor <= 0n) return undefined;
  const rule = ruleInForce(MINIMUM_WAGES, periodEnd);
  if (rule === undefined || fullMonthWageMinor >= rule.value) return undefined;
  const wage = formatMinor(fullMonthWageMinor, 3);
  const minimum = formatMinor(rule.value, 3);
  return {
    code: 'below_minimum_wage',
    severity: 'review',
    en: `Monthly wage JOD ${wage} is below the legal minimum of JOD ${minimum} (Ministry of Labour, ${rule.effectiveFrom} to ${rule.effectiveTo ?? 'now'}). Check the contract.`,
    ar: `الأجر الشهري ${wage} دينار أقل من الحد الأدنى للأجور ${minimum} دينار (وزارة العمل). يرجى مراجعة العقد.`,
  };
};

/** Labour Law Article 47(A): the most one advance instalment may take from the wage. */
export const ADVANCE_INSTALMENT_CAPS: readonly Rule<{ readonly basisPoints: number }>[] = [
  {
    ruleId: 'JO-LL-047-A',
    name: 'Cap on one advance instalment taken from the wage',
    legalCategory: 'labour_law',
    employeeCategory: 'Workers covered by the Labour Law',
    description:
      'An employer may deduct from the wage to recover an advance it gave the worker, provided each instalment ' +
      'recovered is not more than 10% of the wage.',
    formula: 'instalment ≤ 10% of the month’s wage; what is not taken stays owed',
    effectiveFrom: '1996-05-16',
    citations: [{ sourceId: 'JO-LL', article: 'Article 47(A)' }],
    status: 'verified',
    confidence: 'high',
    requiresDocumentation: false,
    configurable: false,
    notes:
      'Read from the law text published by the Ministry of Interior and checked against WageIndicator’s Jordan ' +
      'summary (8 Dec 2026). Applied to every loan and advance HR records, and to final pay too (owner card ' +
      'pending): the law states no exception. The wage is the month’s gross pay in dinars.',
    value: { basisPoints: 1_000 },
  },
];
