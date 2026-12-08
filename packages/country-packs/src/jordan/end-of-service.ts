import { dividedRounded, formatMinor, maxOf, percentOf } from '../core/money.js';
import { isApplicable, ruleInForce } from '../core/rules.js';

import { END_OF_SERVICE_PAY, END_OF_SERVICE_TAX } from './rules.js';
import { overtimeBaseOf } from './overtime.js';
import type { MonthlyComponent } from './payslip.js';
import type { JordanEmployeeProfile } from './profile.js';

/**
 * End-of-service pay and the tax on it (owner, 8 Dec 2026).
 *
 * **The pay** (Labour Law No. 8 of 1996, Article 32): a worker who is not subject to the Social
 * Security Law is owed one month of the last wage for each year of actual service, and a
 * proportional amount for part of a year, whatever the reason the service ends. The pack works it
 * out only for the profile category `outside_ssc_other`, on the payslip of the period the job ends
 * in. The last wage is the full fixed monthly pay for work; the days are calendar days from start
 * to end, ÷ 365. Both are put to HR as a review warning, because the law uses a 12-month average
 * for commission pay and counts only actual service.
 *
 * **The tax** (Income Tax Law Article 4(a)(13)): on any end-of-service gratuity, the Article 32 line
 * or one HR added by contract. The service is split into the three periods the law names, the
 * amount is shared by days of service (the law does not say how; review warning), and 9% is
 * withheld on what is not exempt. Without a start date the old blocking warning stays.
 */

export interface ServiceDates {
  readonly startDate: string;
  readonly endDate?: string;
}

export interface EndOfServicePayLine {
  readonly amountMinor: bigint;
  readonly monthlyBaseMinor: bigint;
  readonly serviceDays: number;
  readonly startDate: string;
  readonly endDate: string;
  readonly ruleId: string;
}

export interface EndOfServiceTaxLine {
  readonly grossMinor: bigint;
  readonly taxableMinor: bigint;
  readonly taxMinor: bigint;
  readonly fullyExemptShareMinor: bigint;
  readonly halfExemptShareMinor: bigint;
  readonly laterShareMinor: bigint;
  readonly ruleId: string;
  readonly aboveNationalContribution: boolean;
}

export const OUTSIDE_SSC_CATEGORY = 'outside_ssc_other';
const DAYS_A_YEAR = 365n;
const DAY_MS = 86_400_000;
/** The national contribution starts above this taxable income (Income Tax Law Article 11). */
const NATIONAL_CONTRIBUTION_FROM_MINOR = 200_000_000n;

const dayNumber = (iso: string): number => Math.floor(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);

/** Days from `from` to `to`, both counted; zero when the range is empty or a date is unreadable. */
const daysIn = (from: string, to: string): bigint => {
  const days = dayNumber(to) - dayNumber(from) + 1;
  return Number.isFinite(days) && days > 0 ? BigInt(days) : 0n;
};

const later = (a: string, b: string): string => (a > b ? a : b);
const earlier = (a: string, b: string): string => (a < b ? a : b);

const nextDay = (iso: string): string =>
  new Date((dayNumber(iso) + 1) * DAY_MS).toISOString().slice(0, 10);

/** The Article 32 pay, when this person is outside Social Security and the job ends this period. */
export const article32Line = (
  profile: JordanEmployeeProfile,
  employment: ServiceDates | undefined,
  period: { readonly periodStart: string; readonly periodEnd: string },
  recurring: readonly MonthlyComponent[],
): EndOfServicePayLine | undefined => {
  if (profile.ssc.category !== OUTSIDE_SSC_CATEGORY) return undefined;
  const endDate = employment?.endDate;
  if (employment === undefined || endDate === undefined) return undefined;
  if (endDate < period.periodStart || endDate > period.periodEnd) return undefined;
  const rule = ruleInForce(END_OF_SERVICE_PAY, endDate);
  const serviceDays = daysIn(employment.startDate, endDate);
  if (rule === undefined || serviceDays === 0n) return undefined;
  const monthlyBaseMinor = overtimeBaseOf(recurring, 'fixed_pay');
  return {
    amountMinor: dividedRounded(
      monthlyBaseMinor * BigInt(rule.value.monthsPerYear) * serviceDays,
      DAYS_A_YEAR,
    ),
    monthlyBaseMinor,
    serviceDays: Number(serviceDays),
    startDate: employment.startDate,
    endDate,
    ruleId: rule.ruleId,
  };
};

/** The tax on an end-of-service amount, or nothing when the dates or the rule are missing. */
export const endOfServiceTax = (
  grossMinor: bigint,
  service: ServiceDates | undefined,
  lastDay: string,
): EndOfServiceTaxLine | undefined => {
  if (grossMinor <= 0n || service === undefined) return undefined;
  const end = service.endDate ?? lastDay;
  // The law in force when it is paid; the service periods are the law's own dates.
  const rule = ruleInForce(END_OF_SERVICE_TAX, lastDay);
  const total = daysIn(service.startDate, end);
  if (rule === undefined || !isApplicable(rule.status) || total === 0n) return undefined;
  const { fullyExemptThrough, halfExemptThrough } = rule.value;
  const fullDays = daysIn(service.startDate, earlier(end, fullyExemptThrough));
  const halfDays = daysIn(
    later(service.startDate, nextDay(fullyExemptThrough)),
    earlier(end, halfExemptThrough),
  );
  const fullShare = (grossMinor * fullDays) / total;
  const halfShare = (grossMinor * halfDays) / total;
  const laterShare = grossMinor - fullShare - halfShare;
  const taxableMinor =
    halfShare - halfShare / 2n + maxOf(0n, laterShare - rule.value.laterExemptMinor);
  return {
    grossMinor,
    taxableMinor,
    taxMinor: percentOf(taxableMinor, rule.value.basisPoints),
    fullyExemptShareMinor: fullShare,
    halfExemptShareMinor: halfShare,
    laterShareMinor: laterShare,
    ruleId: rule.ruleId,
    aboveNationalContribution: taxableMinor > NATIONAL_CONTRIBUTION_FROM_MINOR,
  };
};

const fmt = (minor: bigint): string => formatMinor(minor, 3);

export const article32Explanation = (line: EndOfServicePayLine): { en: string; ar: string } => ({
  en: `JOD ${fmt(line.monthlyBaseMinor)} last monthly wage × ${line.serviceDays} days of service (${line.startDate} to ${line.endDate}) ÷ 365 (Labour Law Art. 32).`,
  ar: `${fmt(line.monthlyBaseMinor)} دينار آخر أجر شهري × ${line.serviceDays} يوم خدمة (${line.startDate} إلى ${line.endDate}) ÷ 365 (قانون العمل م32).`,
});

export const endOfServiceTaxExplanation = (
  line: EndOfServiceTaxLine,
): { en: string; ar: string } => ({
  en:
    `End-of-service pay JOD ${fmt(line.grossMinor)} shared by days of service: to 2009 ${fmt(line.fullyExemptShareMinor)} exempt; ` +
    `2010-2014 ${fmt(line.halfExemptShareMinor)} half exempt; from 2015 ${fmt(line.laterShareMinor)}, first 15,000 exempt. ` +
    `Taxable JOD ${fmt(line.taxableMinor)} × 9% = JOD ${fmt(line.taxMinor)} (Income Tax Law Art. 4(a)(13)).`,
  ar:
    `مكافأة نهاية الخدمة ${fmt(line.grossMinor)} دينار موزعة حسب أيام الخدمة: حتى 2009 ${fmt(line.fullyExemptShareMinor)} معفاة؛ ` +
    `2010-2014 ${fmt(line.halfExemptShareMinor)} نصفها معفى؛ من 2015 ${fmt(line.laterShareMinor)} أول 15,000 معفاة. ` +
    `الخاضع ${fmt(line.taxableMinor)} دينار × 9% = ${fmt(line.taxMinor)} دينار (قانون ضريبة الدخل م4/أ/13).`,
});
