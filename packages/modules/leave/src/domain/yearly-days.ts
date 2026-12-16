import { serviceBetween } from '@work/kernel';

import {
  checkedCarryOver,
  type CarryOverSettings,
  type ServiceBand,
} from './leave-policy-settings.js';
import { instantOf } from './leave-year.js';
import { accept, refuse, type LeaveResult } from './leave-rejection.js';
import { WORKING_DAY_MINUTES } from './leave-vocabulary.js';
import type { LeavePolicyState } from './leave-policy.js';

/**
 * Yearly leave days by years of service (owner ask, 7 Dec 2026): "some companies have different
 * annual leave quantity, from 0-5 years 14, after 5 years 21 days, some of them after 3 years 18
 * days leave, make the HR manager define the rule with ability to adjust individual employee".
 *
 * A band says "from this many full years of service, this many minutes a year". The first band
 * starts at 0 years, so everybody is covered. Years are counted on the first day of the leave year
 * the days are given for; somebody who joins during the year gets the share for the part left
 * (`hire_date` proration). Giving the days is the accrual run, once per leave year.
 *
 * And "the employee can use the last one year annual leaves and first deduction from them": unused
 * days move to the next year at the year's close and are used before the new year's days, ending
 * a number of months into the new year (`carry-over.ts` already spends carried days first).
 */

export interface YearlyDaysChange {
  readonly bands: readonly ServiceBand[];
  readonly carryOver: Partial<CarryOverSettings>;
}

const MAX_BANDS = 10;
const MAX_YEARS = 60;
/** A year of eight-hour working days (security review L-9): more is a typing mistake. */
const MAX_MINUTES = WORKING_DAY_MINUTES * 366;

const bandValid = (band: ServiceBand): boolean =>
  Number.isInteger(band.fromYears) &&
  band.fromYears >= 0 &&
  band.fromYears <= MAX_YEARS &&
  Number.isInteger(band.minutes) &&
  band.minutes >= 0 &&
  band.minutes <= MAX_MINUTES;

/** Sorted by years, the first from 0, no year twice. */
export const checkedBands = (
  bands: readonly ServiceBand[],
): LeaveResult<readonly ServiceBand[]> => {
  if (bands.length === 0 || bands.length > MAX_BANDS) {
    return refuse('service_bands_out_of_range', { field: 'bands' });
  }
  if (!bands.every(bandValid)) return refuse('service_bands_out_of_range', { field: 'bands' });

  const sorted = [...bands].sort((a, b) => a.fromYears - b.fromYears);

  if (sorted[0]?.fromYears !== 0) return refuse('service_bands_start_at_zero');
  if (new Set(sorted.map((band) => band.fromYears)).size !== sorted.length) {
    return refuse('service_bands_repeat_a_year');
  }
  return accept(sorted.map((band) => ({ fromYears: band.fromYears, minutes: band.minutes })));
};

/** Full years of service on a date; 0 before the start date. */
export const fullYearsOn = (startDate: string, onDate: string): number =>
  startDate >= onDate ? 0 : serviceBetween(instantOf(startDate), instantOf(onDate)).years;

/** The yearly minutes the bands give somebody with this many full years. */
export const bandMinutesFor = (bands: readonly ServiceBand[], years: number): number | undefined =>
  [...bands].reverse().find((band) => band.fromYears <= years)?.minutes;

/**
 * The policy with these yearly days. Changed in place, like the limits (6 Dec 2026): what was
 * already given stays; the bands are used by the next "give the year's days", the carry-over by the
 * next year's close.
 */
export const withYearlyDays = (
  state: LeavePolicyState,
  change: YearlyDaysChange,
): LeaveResult<LeavePolicyState> => {
  if (state.status === 'superseded') return refuse('leave_policy_not_published');
  // A rule that already gives days another way keeps it: switching silently would change how a
  // published rule grants (security review L-4). It is changed by drafting a new version.
  if (state.accrualMethod !== 'none' && state.accrualMethod !== 'service_band') {
    return refuse('accrual_method_in_use', { method: state.accrualMethod });
  }

  const bands = checkedBands(change.bands);
  if (!bands.ok) return bands;

  const carryOver = checkedCarryOver(change.carryOver);
  if (!carryOver.ok) return carryOver;

  const {
    carryOverCapMinutes: _cap,
    carryOverCapPercent: _percent,
    carryOverExpiryMonths: _months,
    ...rest
  } = state;

  return accept({
    ...rest,
    ...carryOver.value,
    serviceBands: bands.value,
    accrualMethod: 'service_band',
    accrualAmountMinutes: 0,
    prorationBasis: 'hire_date',
  });
};

const monthIndex = (isoDate: string): number => {
  const [year = '0', month = '1'] = isoDate.split('-');
  return Number(year) * 12 + Number(month) - 1;
};

/**
 * The part of a year's days not earned yet on a date (owner, 7 Dec 2026: "when the year starts the
 * employee does not get all the days at once ... the first month he will get 1.16 days, like 14
 * days / 12 months"). For a rule with yearly days by years of service, the year's grant is earned
 * a twelfth at the start of each month; somebody who joined during the year earns their share over
 * the months from their start. Carried, opening and hand-adjusted days are all usable at once.
 *
 * Kept out of the ledger: the grant stays one entry, and this is subtracted wherever "what can be
 * taken" is asked (a request's balance check, and the balances screens), on the request's first
 * day or today.
 */
export const notYetEarned = (
  policy: Pick<LeavePolicyState, 'serviceBands'>,
  balance: {
    readonly accruedMinutes: number;
    readonly leaveYearStart: string;
    readonly leaveYearEnd: string;
  },
  employmentStart: string | undefined,
  onDate: string,
): number => {
  if (policy.serviceBands === undefined || policy.serviceBands.length === 0) return 0;
  if (balance.accruedMinutes <= 0) return 0;

  const from =
    employmentStart !== undefined && employmentStart > balance.leaveYearStart
      ? employmentStart
      : balance.leaveYearStart;

  if (onDate < from) return balance.accruedMinutes;

  const last = monthIndex(balance.leaveYearEnd);
  const total = last - monthIndex(from) + 1;
  const begun = Math.min(monthIndex(onDate), last) - monthIndex(from) + 1;

  if (total <= 0 || begun >= total) return 0;

  return balance.accruedMinutes - Math.floor((balance.accruedMinutes * begun) / total);
};

/** One month of a year's days being earned: the month (`2026-03`) and how much is earned by its start. */
export interface EarnedByMonth {
  readonly month: string;
  readonly earnedMinutes: number;
}

const monthName = (index: number): string =>
  `${String(Math.floor(index / 12)).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}`;

/**
 * How a year's days add up, month by month (owner, 16 Dec 2026: "add up to end of year balance and
 * sum each month, because the total will not be added at once"). Each month with the total earned
 * by its start, by the same rule as `notYetEarned`, so the last month reaches the whole grant and
 * the month of today matches what can be taken today. Empty where the days are not earned monthly.
 */
export const earningByMonth = (
  policy: Pick<LeavePolicyState, 'serviceBands'>,
  balance: {
    readonly accruedMinutes: number;
    readonly leaveYearStart: string;
    readonly leaveYearEnd: string;
  },
  employmentStart: string | undefined,
): readonly EarnedByMonth[] => {
  if (policy.serviceBands === undefined || policy.serviceBands.length === 0) return [];
  if (balance.accruedMinutes <= 0) return [];

  const from =
    employmentStart !== undefined && employmentStart > balance.leaveYearStart
      ? employmentStart
      : balance.leaveYearStart;
  const first = monthIndex(from);
  const total = monthIndex(balance.leaveYearEnd) - first + 1;

  if (total <= 0 || total > 24) return [];

  return Array.from({ length: total }, (_, k) => ({
    month: monthName(first + k),
    earnedMinutes: Math.floor((balance.accruedMinutes * (k + 1)) / total),
  }));
};
