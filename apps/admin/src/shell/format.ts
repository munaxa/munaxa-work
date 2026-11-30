import type { Language } from './locale';

/**
 * Values people read, rather than values the API stores (M-2).
 *
 * The walkthrough found "As at: 2026-11-29T21:05:44.585Z" (and the same string garbled inside
 * Arabic text), durations as "2400 min" and codes such as `gregorian`. These turn the stored value
 * into the form a Jordanian HR officer writes: day, month, year; whole days where the API counted in
 * minutes. Western digits in both languages, which is the tenant default (`numerals: western`) and
 * what the rest of the portal shows.
 *
 * Formatting only. No date is computed here and no duration is derived: a figure the API did not
 * publish is never shown.
 */

const locale = (language: Language): string => (language === 'ar' ? 'ar-u-nu-latn' : 'en-GB');

const asDate = (value: string | Date | undefined): Date | undefined => {
  if (value === undefined) return undefined;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
};

/** A civil date (`YYYY-MM-DD`) stays the date it names; an instant shows its UTC calendar day. */
export const formatDate = (value: string | Date | undefined, language: Language): string => {
  const date = asDate(value);
  if (date === undefined) return typeof value === 'string' ? value : '—';
  return new Intl.DateTimeFormat(locale(language), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
};

/** An instant, with the time of day, in the company's time zone when known. */
export const formatDateTime = (
  value: string | Date | undefined,
  language: Language,
  timeZone = 'Asia/Amman',
): string => {
  const date = asDate(value);
  if (date === undefined) return typeof value === 'string' ? value : '—';
  return new Intl.DateTimeFormat(locale(language), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  }).format(date);
};

/** The minutes in one working day when the API counts leave in minutes and a day is eight hours. */
export const MINUTES_PER_DAY = 480;

/**
 * The plural form a count takes. Arabic's rules are used for both languages because they are a
 * superset (zero, one, two, few, many, other): English defines every form as its plural except
 * `one`, so one table of keys serves both and "3 أيام", "11 يومًا", "1 day", "5 days" all come out
 * right.
 */
const PLURAL = new Intl.PluralRules('ar');

const counted = (value: number, unit: string, t: (key: string) => string): string =>
  `${String(value)} ${t(`admin.unit.${unit}.${PLURAL.select(Math.abs(value))}`)}`;

/**
 * A leave duration the API published in minutes, as days, then hours and minutes for a part day.
 *
 * Leave stores every duration as minutes against an eight-hour day for day-based types
 * (`durationBasis: days`). Shown as "5 days" or "6 days 5 hours 20 minutes" rather than
 * "2400 min". Formatting only: nothing is summed. A negative figure keeps its sign on the first
 * part, so a balance that is a day short reads "-1 day".
 */
export const durationText = (minutes: number, t: (key: string) => string): string => {
  const sign = minutes < 0 ? '-' : '';
  const whole = Math.abs(Math.round(minutes));
  const days = Math.trunc(whole / MINUTES_PER_DAY);
  const hours = Math.trunc((whole - days * MINUTES_PER_DAY) / 60);
  const rest = whole - days * MINUTES_PER_DAY - hours * 60;
  const parts: string[] = [];
  if (days !== 0 || whole === 0) parts.push(counted(days, 'day', t));
  if (hours !== 0) parts.push(counted(hours, 'hour', t));
  if (rest !== 0) parts.push(counted(rest, 'minute', t));
  return `${sign}${parts.join(' ')}`;
};

/** The same, for a screen that has the language at hand rather than only the translator. */
export const formatMinutesAsDays = (
  minutes: number,
  _language: Language,
  t: (key: string) => string,
): string => durationText(minutes, t);
