import { formatMinor } from '../core/money.js';
import { ruleInForce } from '../core/rules.js';

import { OVERTIME_RATES } from './labour-rules.js';
import type { MonthlyComponent } from './payslip.js';

/**
 * Approved overtime, priced by Labour Law Article 59 (owner, 8 Dec 2026: "pay the approved overtime
 * but in separate line").
 *
 * Two lines at most per person and month, each with its own code so the payslip shows them apart:
 * `jo-overtime-125` for hours on a working day and `jo-overtime-150` for hours on the weekly rest
 * day or a holiday. Both carry the treatment `jo.overtime`: taxable, and outside the Social
 * Security wage (the pack's component register).
 *
 * **The hourly wage** is the monthly wage ÷ 30 ÷ 8. The law does not define an hourly wage; this is
 * the common practice (Article 56: eight hours a day) and the line shows it. Which pay makes up the
 * monthly wage is the pay group's choice (`base`): every fixed monthly item that is pay for work,
 * or the basic salary alone. The amount is worked out exactly and rounded once, to the fils.
 *
 * **The kind of day** is the working calendar's. A day the calendar could not name (`unknown`, or
 * `unscheduled`) is paid at the working-day rate, the least the law allows, and the line is marked
 * for review so HR checks it; the pack never guesses that a Friday was a rest day.
 */

export type OvertimeBase = 'fixed_pay' | 'basic';

export interface OvertimeClaim {
  readonly claimId: string;
  readonly workDate: string;
  readonly minutes: number;
  readonly dayKind: string;
}

export interface OvertimeLine {
  readonly code: 'jo-overtime-125' | 'jo-overtime-150';
  readonly minutes: number;
  readonly rateBasisPoints: number;
  /** The monthly wage the hour is priced from, in fils. */
  readonly monthlyBaseMinor: bigint;
  /** The hourly wage, rounded to the fils, for display only. */
  readonly hourlyMinor: bigint;
  readonly amountMinor: bigint;
  readonly claimIds: readonly string[];
  /** Days the calendar could not name, paid at the working-day rate. */
  readonly unconfirmedDates: readonly string[];
  /** The earliest day worked: before the period means a claim approved after its own month. */
  readonly earliestWorkDate: string;
  readonly ruleId: string;
}

/** Recurring items that are not pay for work, so never part of the usual wage. */
const NOT_WAGE = new Set(['jo.expense_reimbursement', 'jo.overtime', 'jo.end_of_service']);

export const overtimeBaseOf = (
  recurring: readonly MonthlyComponent[],
  base: OvertimeBase,
): bigint =>
  recurring
    .filter((c) =>
      base === 'basic'
        ? c.payrollTreatmentCode === 'jo.basic'
        : !NOT_WAGE.has(c.payrollTreatmentCode),
    )
    .reduce((sum, c) => sum + c.fullMonthAmountMinor, 0n);

const REST_KINDS = new Set(['rest', 'holiday']);
const KNOWN_WORKING = 'working';

/** 30 days × 8 hours × 60 minutes × 10 000 basis points. */
const DIVISOR = 30n * 8n * 60n * 10_000n;

/** Exact, rounded half up to the fils: base × minutes × rate ÷ (30 × 8 × 60 × 10 000). */
const priced = (baseMinor: bigint, minutes: number, rateBasisPoints: number): bigint => {
  const numerator = baseMinor * BigInt(minutes) * BigInt(rateBasisPoints);
  return (numerator * 2n + DIVISOR) / (2n * DIVISOR);
};

const hourlyOf = (baseMinor: bigint): bigint => (baseMinor * 2n + 240n) / 480n;

export const overtimeLines = (
  claims: readonly OvertimeClaim[],
  recurring: readonly MonthlyComponent[],
  base: OvertimeBase,
  periodEnd: string,
): OvertimeLine[] => {
  const rule = ruleInForce(OVERTIME_RATES, periodEnd);
  const paid = claims.filter((c) => Number.isInteger(c.minutes) && c.minutes > 0);
  if (rule === undefined || paid.length === 0) return [];
  const monthlyBaseMinor = overtimeBaseOf(recurring, base);
  const groups = [
    {
      code: 'jo-overtime-125' as const,
      rate: rule.value.workDay,
      claims: paid.filter((c) => !REST_KINDS.has(c.dayKind)),
    },
    {
      code: 'jo-overtime-150' as const,
      rate: rule.value.restDay,
      claims: paid.filter((c) => REST_KINDS.has(c.dayKind)),
    },
  ];
  return groups
    .filter((g) => g.claims.length > 0)
    .map((g) => {
      const minutes = g.claims.reduce((sum, c) => sum + c.minutes, 0);
      return {
        code: g.code,
        minutes,
        rateBasisPoints: g.rate,
        monthlyBaseMinor,
        hourlyMinor: hourlyOf(monthlyBaseMinor),
        amountMinor: priced(monthlyBaseMinor, minutes, g.rate),
        claimIds: g.claims.map((c) => c.claimId),
        unconfirmedDates: g.claims
          .filter((c) => c.dayKind !== KNOWN_WORKING && !REST_KINDS.has(c.dayKind))
          .map((c) => c.workDate),
        earliestWorkDate: g.claims.map((c) => c.workDate).sort()[0] ?? periodEnd,
        ruleId: rule.ruleId,
      };
    });
};

/** The line's explanation, in both languages. */
export const overtimeExplanation = (line: OvertimeLine): { en: string; ar: string } => {
  const hours = (line.minutes / 60).toFixed(2);
  const hourly = formatMinor(line.hourlyMinor, 3);
  const percent = String(line.rateBasisPoints / 100);
  const day = line.code === 'jo-overtime-150' ? 'rest day or holiday' : 'working day';
  const dayAr = line.code === 'jo-overtime-150' ? 'يوم عطلة أو عطلة رسمية' : 'يوم عمل';
  return {
    en: `${hours} hours on a ${day} × JOD ${hourly} an hour (monthly wage ÷ 30 ÷ 8) × ${percent}% (Labour Law Art. 59).`,
    ar: `${hours} ساعة في ${dayAr} × ${hourly} دينار للساعة (الأجر الشهري ÷ 30 ÷ 8) × ${percent}% (قانون العمل م59).`,
  };
};
