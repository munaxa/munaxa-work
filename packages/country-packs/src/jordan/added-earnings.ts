import type { MonthlyComponent } from './payslip.js';
import type { Money, PortInput, PortLine, PortOutput } from './country-rule-port.js';
import { JORDAN_PACK_ID, JORDAN_PACK_VERSION } from './pack-version.js';
import {
  overtimeExplanation,
  overtimeLines,
  type OvertimeBase,
  type OvertimeLine,
} from './overtime.js';
import { leavePayoutExplanation, leavePayoutLine, type LeavePayoutLine } from './leaving.js';

/**
 * Earnings the Jordan pack adds to a payslip itself, each on its own line: approved overtime
 * (Labour Law Article 59, ADR-0092) and untaken annual leave paid on leaving (Article 63).
 */

export interface AddedEarnings {
  readonly paid: readonly {
    componentCode: string;
    payrollTreatmentCode: string;
    amountMinor: bigint;
  }[];
  readonly lines: PortOutput['earnings'];
}

/** Earnings the pack adds itself: approved overtime and unused leave paid on leaving. */
export const addedEarnings = (
  input: PortInput,
  recurring: readonly MonthlyComponent[],
): AddedEarnings => {
  const overtime = overtimeLines(
    input.snapshot.leave?.overtime ?? [],
    recurring,
    baseOf(input.overtimeBase),
    input.periodEnd,
  );
  const payout = leavePayoutLine(input.snapshot.leave?.unusedOnLeaving, recurring);
  const payouts = payout === undefined ? [] : [payout];
  return {
    paid: [
      ...overtime.map((line) => ({
        componentCode: line.code,
        payrollTreatmentCode: 'jo.overtime',
        amountMinor: line.amountMinor,
      })),
      ...payouts.map((line) => ({
        componentCode: LEAVE_PAYOUT_CODE,
        payrollTreatmentCode: 'jo.leave_encashment',
        amountMinor: line.amountMinor,
      })),
    ],
    lines: [...overtime.map(overtimeLineOf), ...payouts.map(payoutLineOf)],
  };
};

const baseOf = (value: string | undefined): OvertimeBase =>
  value === 'basic' ? 'basic' : 'fixed_pay';

/** An overtime line as the payslip shows it: hours, hourly wage and rate in its explanation. */
const overtimeLineOf = (line: OvertimeLine): PortLine => {
  const explanation = overtimeExplanation(line);
  return {
    code: line.code,
    payrollTreatmentCode: 'jo.overtime',
    amount: money(line.amountMinor),
    calculationReason:
      line.code === 'jo-overtime-150' ? 'jo_overtime_rest_day' : 'jo_overtime_working_day',
    statutorySourceCode: 'JO-LL-Art59',
    statutory: {
      packId: JORDAN_PACK_ID,
      packVersion: JORDAN_PACK_VERSION,
      ruleIds: [line.ruleId],
      explanationEn: explanation.en,
      explanationAr: explanation.ar,
      warnings: line.unconfirmedDates.length > 0 ? ['overtime_day_not_confirmed'] : [],
      overtimeMinutes: line.minutes,
      overtimeRateBasisPoints: line.rateBasisPoints,
      hourlyWageMinor: line.hourlyMinor.toString(),
      overtimeBaseMinor: line.monthlyBaseMinor.toString(),
      claimIds: line.claimIds,
    },
  };
};

const LEAVE_PAYOUT_CODE = 'jo-leave-payout';

/** Untaken annual leave paid on leaving, with the days and the daily wage in its sentence. */
const payoutLineOf = (line: LeavePayoutLine): PortLine => {
  const explanation = leavePayoutExplanation(line);
  return {
    code: LEAVE_PAYOUT_CODE,
    payrollTreatmentCode: 'jo.leave_encashment',
    amount: money(line.amountMinor),
    calculationReason: 'jo_unused_leave_on_leaving',
    statutorySourceCode: 'JO-LL-Art63',
    statutory: {
      packId: JORDAN_PACK_ID,
      packVersion: JORDAN_PACK_VERSION,
      ruleIds: [line.ruleId],
      explanationEn: explanation.en,
      explanationAr: explanation.ar,
      warnings: [],
      leaveMinutes: line.minutes,
      dailyWageMinor: line.dailyMinor.toString(),
    },
  };
};

export const money = (amountMinor: bigint): Money => ({
  amountMinor,
  currencyCode: 'JOD',
  currencyExponent: 3,
});
