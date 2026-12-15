/**
 * Fingerprint software stores the time on the wall, with no zone: 09:13 means 09:13 in Amman. The
 * connector turns that into an instant with the device's time zone (the computer's own unless the
 * settings say otherwise), so Work receives the true moment with its offset.
 */

const WALL = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?$/;

/** The computer's own time zone, as the operating system reports it. */
export const computerZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

export const isZone = (zone: string): boolean => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

/** How far the zone is ahead of UTC at an instant, in milliseconds. */
const offsetAt = (zone: string, instant: number): number => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instant));
  const value = (type: string): number => Number(parts.find((part) => part.type === type)?.value);
  const asUtc = Date.UTC(
    value('year'),
    value('month') - 1,
    value('day'),
    value('hour'),
    value('minute'),
    value('second'),
  );
  return asUtc - Math.floor(instant / 1000) * 1000;
};

/**
 * The instant a wall-clock time meant in a zone. The fields are read from `wall` as if it were UTC
 * (that is how a driver hands over a time it was told has no zone).
 */
export const wallToInstant = (wall: Date, zone: string): Date => {
  const guess = wall.getTime();
  const first = guess - offsetAt(zone, guess);
  // Once more at the answer, for the hour a clock change moves.
  return new Date(guess - offsetAt(zone, first));
};

/** A wall-clock text ("2026-12-15 09:13:00") as an instant in the zone, or undefined. */
export const wallTextToInstant = (text: string, zone: string): Date | undefined => {
  const match = WALL.exec(text.trim());
  if (match === null) return undefined;
  const [, y, mo, d, h, mi, s] = match;
  const wall = new Date(
    Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s ?? '0')),
  );
  return Number.isNaN(wall.getTime()) ? undefined : wallToInstant(wall, zone);
};

/** An instant as ISO 8601 with the zone's offset, the way Work is sent it. */
export const withOffset = (instant: Date, zone: string): string => {
  const offset = offsetAt(zone, instant.getTime());
  const local = new Date(instant.getTime() + offset).toISOString().slice(0, 19);
  const sign = offset < 0 ? '-' : '+';
  const minutes = Math.abs(offset) / 60_000;
  const hh = String(Math.floor(minutes / 60)).padStart(2, '0');
  const mm = String(minutes % 60).padStart(2, '0');
  return `${local}${sign}${hh}:${mm}`;
};

/** The wall-clock text of an instant in a zone, "2026-12-15 09:13", for the settings page. */
export const wallText = (instant: Date, zone: string): string =>
  new Date(instant.getTime() + offsetAt(zone, instant.getTime()))
    .toISOString()
    .slice(0, 16)
    .replace('T', ' ');
