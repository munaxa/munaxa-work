import { formatMinor } from '../core/money.js';
import { ruleInForce } from '../core/rules.js';

import { UNUSED_LEAVE_ON_LEAVING } from './labour-rules.js';

import { overtimeBaseOf } from './overtime.js';
import type { MonthlyComponent } from './payslip.js';

/**
 * Annual leave not taken when the job ends, paid in cash (Labour Law No. 8 of 1996, Article 63;
 * owner, 8 Dec 2026).
 *
 * Leave states the days (minutes ÷ 480, the working day it counts yearly days in). Article 61 gives
 * annual leave "with full pay", so a day is priced at the full fixed monthly pay that is pay for
 * work, ÷ 30, the same practice as the daily wage in overtime; the pay group's overtime choice does
 * not change it. Worked out exactly from minutes and rounded once, to the fils. Treatment
 * `jo.leave_encashment`: taxed, outside the Social Security wage.
 */

export interface LeavingLeave {
  readonly endDate: string;
  readonly minutes: number;
  readonly days: number;
}

export interface LeavePayoutLine {
  readonly minutes: number;
  readonly days: number;
  readonly monthlyBaseMinor: bigint;
  readonly dailyMinor: bigint;
  readonly amountMinor: bigint;
  readonly endDate: string;
  readonly ruleId: string;
}

/** The working day Leave counts yearly days in. */
const DAY_MINUTES = 480n;

export const leavePayoutLine = (
  leaving: LeavingLeave | undefined,
  recurring: readonly MonthlyComponent[],
): LeavePayoutLine | undefined => {
  if (leaving === undefined || !Number.isInteger(leaving.minutes) || leaving.minutes <= 0) {
    return undefined;
  }
  const rule = ruleInForce(UNUSED_LEAVE_ON_LEAVING, leaving.endDate);
  if (rule === undefined) return undefined;
  const perMonth = BigInt(rule.value.daysPerMonth);
  const divisor = perMonth * DAY_MINUTES;
  const monthlyBaseMinor = overtimeBaseOf(recurring, 'fixed_pay');
  const numerator = monthlyBaseMinor * BigInt(leaving.minutes);
  return {
    minutes: leaving.minutes,
    days: leaving.days,
    monthlyBaseMinor,
    dailyMinor: (monthlyBaseMinor * 2n + perMonth) / (2n * perMonth),
    amountMinor: (numerator * 2n + divisor) / (2n * divisor),
    endDate: leaving.endDate,
    ruleId: rule.ruleId,
  };
};

export const leavePayoutExplanation = (line: LeavePayoutLine): { en: string; ar: string } => {
  const daily = formatMinor(line.dailyMinor, 3);
  const days = line.days.toFixed(2);
  return {
    en: `${days} days of annual leave not taken by ${line.endDate} × JOD ${daily} a day (monthly pay ÷ 30) (Labour Law Art. 63).`,
    ar: `${days} يوم إجازة سنوية لم تُستخدم حتى ${line.endDate} × ${daily} دينار لليوم (الأجر الشهري ÷ 30) (قانون العمل م63).`,
  };
};
