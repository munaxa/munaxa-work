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
import {
  article32Explanation,
  article32Line,
  endOfServiceTaxExplanation,
  type EndOfServicePayLine,
  type EndOfServiceTaxLine,
} from './end-of-service.js';
import type { JordanEmployeeProfile } from './profile.js';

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
  /** All end-of-service pay on this payslip: HR's own line and the Article 32 line. */
  readonly endOfServiceMinor: bigint;
}

const END_OF_SERVICE_TREATMENT = 'jo.end_of_service';

/** Earnings the pack adds itself: approved overtime and unused leave paid on leaving. */
export const addedEarnings = (
  input: PortInput,
  recurring: readonly MonthlyComponent[],
  profile: JordanEmployeeProfile,
): AddedEarnings => {
  const overtime = overtimeLines(
    input.snapshot.leave?.overtime ?? [],
    recurring,
    baseOf(input.overtimeBase),
    input.periodEnd,
  );
  const payout = leavePayoutLine(input.snapshot.leave?.unusedOnLeaving, recurring);
  const payouts = payout === undefined ? [] : [payout];
  const fromHr = input.earnings
    .filter((line) => line.payrollTreatmentCode === END_OF_SERVICE_TREATMENT)
    .reduce((sum, line) => sum + line.amount.amountMinor, 0n);
  // A gratuity HR already entered is never paid twice.
  const article32 =
    fromHr > 0n ? undefined : article32Line(profile, input.snapshot.employment, input, recurring);
  const gratuities = article32 === undefined ? [] : [article32];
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
      ...gratuities.map((line) => ({
        componentCode: END_OF_SERVICE_CODE,
        payrollTreatmentCode: END_OF_SERVICE_TREATMENT,
        amountMinor: line.amountMinor,
      })),
    ],
    lines: [
      ...overtime.map((line) => overtimeLineOf(line, input.periodStart)),
      ...payouts.map(payoutLineOf),
      ...gratuities.map(article32LineOf),
    ],
    endOfServiceMinor: fromHr + (article32?.amountMinor ?? 0n),
  };
};

const baseOf = (value: string | undefined): OvertimeBase =>
  value === 'basic' ? 'basic' : 'fixed_pay';

/** An overtime line as the payslip shows it: hours, hourly wage and rate in its explanation. */
const overtimeLineOf = (line: OvertimeLine, periodStart: string): PortLine => {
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
      warnings: [
        ...(line.unconfirmedDates.length > 0 ? ['overtime_day_not_confirmed'] : []),
        ...(line.earliestWorkDate < periodStart ? ['overtime_paid_late'] : []),
      ],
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

const END_OF_SERVICE_CODE = 'jo-end-of-service';

/** The Article 32 pay, with the wage and days of service in its sentence. */
const article32LineOf = (line: EndOfServicePayLine): PortLine => {
  const explanation = article32Explanation(line);
  return {
    code: END_OF_SERVICE_CODE,
    payrollTreatmentCode: END_OF_SERVICE_TREATMENT,
    amount: money(line.amountMinor),
    calculationReason: 'jo_end_of_service_article_32',
    statutorySourceCode: 'JO-LL-Art32',
    statutory: {
      packId: JORDAN_PACK_ID,
      packVersion: JORDAN_PACK_VERSION,
      ruleIds: [line.ruleId],
      explanationEn: explanation.en,
      explanationAr: explanation.ar,
      warnings: ['end_of_service_check'],
      serviceDays: line.serviceDays,
      lastWageMinor: line.monthlyBaseMinor.toString(),
    },
  };
};

/** The income tax withheld on end-of-service pay, on its own line (Income Tax Law Art. 4(a)(13)). */
export const endOfServiceTaxLineOf = (line: EndOfServiceTaxLine): PortLine => {
  const explanation = endOfServiceTaxExplanation(line);
  const split = line.fullyExemptShareMinor > 0n || line.halfExemptShareMinor > 0n;
  return {
    code: 'jo-eos-income-tax',
    payrollTreatmentCode: 'statutory',
    amount: money(line.taxMinor),
    calculationReason: 'jo_end_of_service_income_tax',
    statutorySourceCode: 'JO-ITL-Art4-a-13',
    priority: 13,
    statutory: {
      packId: JORDAN_PACK_ID,
      packVersion: JORDAN_PACK_VERSION,
      liabilityKind: 'income_tax',
      ruleIds: [line.ruleId],
      explanationEn: explanation.en,
      explanationAr: explanation.ar,
      warnings: [
        ...(split ? ['end_of_service_tax_split_assumed'] : []),
        ...(line.aboveNationalContribution ? ['end_of_service_national_contribution'] : []),
      ],
    },
  };
};

export const money = (amountMinor: bigint): Money => ({
  amountMinor,
  currencyCode: 'JOD',
  currencyExponent: 3,
});
