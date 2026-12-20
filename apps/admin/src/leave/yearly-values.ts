import { optionalNumber, text } from '../shell/form-data';

/** What the yearly-days fields send: bands of days by years of service, and the carry-over. */

const DAY_MINUTES = 480;
const BAND_ROWS = 5;

export const minutesOf = (days: number): number => Math.round(days * DAY_MINUTES);

/** The filled band rows: "from N years" with "D days". A row with no days is left out. */
export const bandsOf = (form: FormData): { fromYears: number; minutes: number }[] =>
  Array.from({ length: BAND_ROWS }, (_, index) => ({
    fromYears: optionalNumber(form, `fromYears${String(index)}`),
    days: optionalNumber(form, `days${String(index)}`),
  }))
    .filter((row) => row.days !== undefined)
    .map((row) => ({ fromYears: row.fromYears ?? 0, minutes: minutesOf(row.days ?? 0) }));

export const carryOf = (form: FormData): Record<string, unknown> => {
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
