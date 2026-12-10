import type { Language } from '../shell/locale';
import type { OwnPunch } from './views';

/** A clock time in the employee's own zone, with Latin digits in both languages. */
export const clockTime = (iso: string | undefined, zone: string, language: Language): string => {
  if (iso === undefined) return '—';
  const at = new Date(iso);

  if (Number.isNaN(at.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat(`${language}-u-nu-latn`, {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: zone,
    }).format(at);
  } catch {
    return iso.slice(11, 16);
  }
};

/** A civil date written out ("Sun 7 Dec"), read as a date and never shifted by a zone. */
export const dayLabel = (civil: string, language: Language): string => {
  const at = new Date(`${civil}T12:00:00Z`);

  if (Number.isNaN(at.getTime())) return civil;
  return new Intl.DateTimeFormat(`${language}-u-nu-latn`, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(at);
};

/** Minutes as hours and minutes ("7 h 45 min"). */
export const duration = (minutes: number): string => {
  const whole = Math.max(0, Math.round(minutes));
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;

  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
};

/** Where the reader stands today: the latest punch dated today, or none. */
export const latestToday = (punches: readonly OwnPunch[], today: string): OwnPunch | undefined =>
  punches.filter((punch) => punch.attendanceDate === today).at(-1);

/** A month as `YYYY-MM`, its first and last dates, and the months either side of it. */
export const monthOf = (
  requested: string | undefined,
  today: string,
): {
  readonly month: string;
  readonly from: string;
  readonly to: string;
  readonly previous: string;
  readonly next: string;
} => {
  const month =
    requested !== undefined && /^\d{4}-(0[1-9]|1[0-2])$/.test(requested)
      ? requested
      : today.slice(0, 7);
  const [year, number] = month.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const shift = (by: number): string => {
    const at = new Date(Date.UTC(year, number - 1 + by, 1));
    return `${at.getUTCFullYear()}-${String(at.getUTCMonth() + 1).padStart(2, '0')}`;
  };

  return {
    month,
    from: `${month}-01`,
    to: `${month}-${String(last).padStart(2, '0')}`,
    previous: shift(-1),
    next: shift(1),
  };
};

/**
 * The instant a wall-clock time on a civil date is in a zone ("2026-12-08", "17:05",
 * "Asia/Amman"), as ISO. Worked out from the zone's own offset at that moment, so a date across a
 * daylight-saving change is still right. `undefined` for a malformed date or time.
 */
export const instantIn = (civil: string, time: string, zone: string): string | undefined => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(civil) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    return undefined;
  }
  const asUtc = new Date(`${civil}T${time}:00Z`);

  if (Number.isNaN(asUtc.getTime())) return undefined;
  const offsetAt = (at: Date): number => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(at);
    const part = (type: string): number => Number(parts.find((one) => one.type === type)?.value);
    const wall = Date.UTC(
      part('year'),
      part('month') - 1,
      part('day'),
      part('hour'),
      part('minute'),
      part('second'),
    );
    return wall - at.getTime();
  };
  try {
    const first = asUtc.getTime() - offsetAt(asUtc);
    const settled = asUtc.getTime() - offsetAt(new Date(first));
    return new Date(settled).toISOString();
  } catch {
    return undefined;
  }
};
