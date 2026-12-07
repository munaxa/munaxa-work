'use server';

import { apiSend } from '../shell/api-write';
import { backOf, optionalNumber, text } from '../shell/form-data';
import { finish, refuse } from '../shell/form-result';

/**
 * Yearly leave days (owner asks, 7 Dec 2026): the HR manager's days-a-year by years of service and
 * carry-over on a rule, one person's own yearly days, and starting a leave year. The API decides
 * who may and checks every value; days go as minutes of an eight-hour day, as on the balances.
 */

const DAY_MINUTES = 480;
const BAND_ROWS = 5;

const minutesOf = (days: number): number => Math.round(days * DAY_MINUTES);

/** The filled band rows: "from N years" with "D days". A row with no days is left out. */
const bandsOf = (form: FormData): { fromYears: number; minutes: number }[] =>
  Array.from({ length: BAND_ROWS }, (_, index) => ({
    fromYears: optionalNumber(form, `fromYears${String(index)}`),
    days: optionalNumber(form, `days${String(index)}`),
  }))
    .filter((row) => row.days !== undefined)
    .map((row) => ({ fromYears: row.fromYears ?? 0, minutes: minutesOf(row.days ?? 0) }));

const carryOf = (form: FormData): Record<string, unknown> => {
  const method = text(form, 'carryOverMethod') || 'none';
  const capDays = optionalNumber(form, 'carryOverCapDays');
  const months = optionalNumber(form, 'carryOverExpiryMonths');

  return {
    carryOverMethod: method,
    ...(method === 'capped_minutes' && capDays !== undefined
      ? { carryOverCapMinutes: minutesOf(capDays) }
      : {}),
    ...(method !== 'none' && months !== undefined && months > 0
      ? { carryOverExpiryMonths: months }
      : {}),
  };
};

export const setYearlyDays = async (form: FormData): Promise<void> => {
  const outcome = await apiSend(
    'PATCH',
    `/leave/policies/${encodeURIComponent(text(form, 'leavePolicyId'))}/yearly-days`,
    {
      expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
      bands: bandsOf(form),
      ...carryOf(form),
    },
  );
  return finish(outcome, backOf(form), 'admin.result.yearlyDaysSaved');
};

const pad = (value: number): string => String(value).padStart(2, '0');

/** The leave year starting in `year` on the rule's start month and day, as ISO dates. */
const yearBounds = (form: FormData): { start: string; end: string; dayBefore: string } => {
  const year = optionalNumber(form, 'year') ?? new Date().getUTCFullYear();
  const month = optionalNumber(form, 'startMonth') ?? 1;
  const day = optionalNumber(form, 'startDay') ?? 1;
  const start = new Date(Date.UTC(year, month - 1, day));
  const next = new Date(Date.UTC(year + 1, month - 1, day));
  const iso = (at: Date): string =>
    `${String(at.getUTCFullYear())}-${pad(at.getUTCMonth() + 1)}-${pad(at.getUTCDate())}`;

  return {
    start: iso(start),
    end: iso(new Date(next.getTime() - 86_400_000)),
    dayBefore: iso(new Date(start.getTime() - 86_400_000)),
  };
};

/**
 * Starting a leave year: bring balances up to date, close the year before (its unused days move by
 * the rule, last year's carried days lapse), give everyone the year's days, and bring balances up
 * to date again. Each step is safe to repeat: a closed year is not closed twice (the API answers
 * 409 "already closed", taken here as done) and nobody is given the same year twice. The closure
 * sums each balance from the ledger itself, so a recalculation still pending does not change it.
 */
export const startLeaveYear = async (form: FormData): Promise<void> => {
  const leavePolicyId = text(form, 'leavePolicyId');
  const bounds = yearBounds(form);
  const back = backOf(form);

  // Closing a year that has not ended would move days somebody may still take in it.
  if (bounds.start > new Date().toISOString().slice(0, 10)) {
    return refuse(back, 'admin.yearly.notYet');
  }

  await apiSend('POST', '/leave/balances/recalculation', {});

  const closed = await apiSend('POST', '/leave/leave-years/closure', {
    leavePolicyId,
    onDate: bounds.dayBefore,
    limit: 1000,
  });

  // Only "already closed" means done; any other refusal is shown (security review L-5).
  const alreadyClosed =
    closed.kind === 'failed' &&
    closed.status === 409 &&
    (closed.detail ?? '').includes('leave_year_already_closed');

  if (closed.kind === 'failed' && !alreadyClosed) {
    return finish(closed, back, 'admin.result.leaveYearStarted');
  }

  const given = await apiSend('POST', '/leave/accrual-runs', {
    leavePolicyId,
    periodStart: bounds.start,
    periodEnd: bounds.end,
    limit: 1000,
  });

  await apiSend('POST', '/leave/balances/recalculation', {});
  return finish(given, back, 'admin.result.leaveYearStarted');
};

/** Ending carried days whose months are up, for a rule that sets a number of months. */
export const endCarriedDays = async (form: FormData): Promise<void> => {
  const outcome = await apiSend('POST', '/leave/carry-over/expiry', {
    leavePolicyId: text(form, 'leavePolicyId'),
    onDate: new Date().toISOString().slice(0, 10),
    limit: 1000,
  });

  await apiSend('POST', '/leave/balances/recalculation', {});
  return finish(outcome, backOf(form), 'admin.result.carriedDaysEnded');
};

export const setPersonalDays = async (form: FormData): Promise<void> => {
  const outcome = await apiSend('PUT', '/leave/personal-days', {
    employmentId: text(form, 'employmentId'),
    leaveTypeId: text(form, 'leaveTypeId'),
    minutesPerYear: minutesOf(optionalNumber(form, 'days') ?? 0),
    note: text(form, 'note'),
  });
  return finish(outcome, backOf(form), 'admin.result.personalDaysSaved');
};

export const clearPersonalDays = async (form: FormData): Promise<void> => {
  const outcome = await apiSend('POST', '/leave/personal-days/clearing', {
    employmentId: text(form, 'employmentId'),
    leaveTypeId: text(form, 'leaveTypeId'),
  });
  return finish(outcome, backOf(form), 'admin.result.personalDaysCleared');
};
