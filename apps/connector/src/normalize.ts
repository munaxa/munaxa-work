import { createHash } from 'node:crypto';

import type { Reading } from './store.js';
import { wallTextToInstant, wallToInstant, withOffset } from './time-zone.js';

/**
 * Every source's rows become the same reading: the number as the table holds it, a true instant with the
 * device zone's offset, in / out / break / unknown, and a stable reference so a row read twice is
 * the same reading. No vendor column goes further than this file.
 */

export interface RawReading {
  readonly number: unknown;
  readonly time: unknown;
  readonly direction?: unknown;
  readonly device?: unknown;
  readonly name?: unknown;
}

export type Direction = 'in' | 'out' | 'break_start' | 'break_end' | 'unknown';

/**
 * What fingerprint software writes for in and out. ZKTeco: I/O, or 0 in, 1 out, 2 break out,
 * 3 break in, 4 overtime in, 5 overtime out. Words in English and Arabic as other systems write them.
 */
const DIRECTIONS: Readonly<Record<string, Direction>> = {
  i: 'in',
  in: 'in',
  '0': 'in',
  'check in': 'in',
  'check-in': 'in',
  checkin: 'in',
  'clock in': 'in',
  entry: 'in',
  دخول: 'in',
  o: 'out',
  out: 'out',
  '1': 'out',
  'check out': 'out',
  'check-out': 'out',
  checkout: 'out',
  'clock out': 'out',
  exit: 'out',
  خروج: 'out',
  '2': 'break_start',
  'break out': 'break_start',
  '3': 'break_end',
  'break in': 'break_end',
  '4': 'in',
  '5': 'out',
};

export const directionOf = (value: unknown): Direction => {
  if (value === undefined || value === null) return 'unknown';
  return DIRECTIONS[String(value).trim().toLowerCase()] ?? 'unknown';
};

/**
 * The user number exactly as the table holds it, letters included (owner, 15 Dec 2026: A-222,
 * 222, xxx22), or undefined when it is empty or too long. Work matches it to the employee number.
 */
export const numberOf = (value: unknown): string | undefined => {
  if (value === undefined || value === null) return undefined;
  const text = String(value).trim();
  return /^[A-Za-z0-9][A-Za-z0-9._/-]{0,31}$/.test(text) ? text : undefined;
};

const textOf = (value: unknown, max: number): string | undefined => {
  if (value === undefined || value === null) return undefined;
  const text = String(value).trim().slice(0, max);
  return text === '' ? undefined : text;
};

/**
 * The instant of a reading. A `Date` from a source that hands over wall-clock times (SQL Server,
 * MySQL, Access) is read as the wall clock in the zone; text is always a wall clock unless it
 * carries its own offset; a `Date` from a source that knows the zone is already an instant.
 */
export const instantOf = (
  value: unknown,
  zone: string,
  wallClockDates: boolean,
): Date | undefined => {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return undefined;
    return wallClockDates ? wallToInstant(value, zone) : value;
  }
  if (typeof value === 'string') {
    if (/(Z|[+-]\d{2}:?\d{2})$/.test(value.trim())) {
      const parsed = new Date(value);
      return Number.isNaN(parsed.getTime()) ? undefined : parsed;
    }
    return wallTextToInstant(value, zone);
  }
  return undefined;
};

export const refOf = (number: string, at: Date, device: string | undefined): string =>
  createHash('sha256')
    .update(`${number}|${at.toISOString()}|${device ?? ''}`)
    .digest('hex')
    .slice(0, 32);

export interface Normalised {
  readonly readings: readonly Reading[];
  /** Rows whose number or time could not be read. Counted for the log, never sent. */
  readonly skipped: number;
}

export const normalise = (
  rows: readonly RawReading[],
  zone: string,
  wallClockDates: boolean,
): Normalised => {
  const readings: Reading[] = [];
  let skipped = 0;
  for (const row of rows) {
    const number = numberOf(row.number);
    const at = instantOf(row.time, zone, wallClockDates);
    if (number === undefined || at === undefined) {
      skipped += 1;
      continue;
    }
    const device = textOf(row.device, 128);
    const name = textOf(row.name, 120);
    readings.push({
      ref: refOf(number, at, device),
      number,
      at: withOffset(at, zone),
      atMs: at.getTime(),
      direction: directionOf(row.direction),
      ...(device === undefined ? {} : { device }),
      ...(name === undefined ? {} : { name }),
    });
  }
  return { readings, skipped };
};
