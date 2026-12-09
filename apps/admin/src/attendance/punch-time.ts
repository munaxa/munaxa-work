/**
 * A wall-clock time on a civil date in a named zone, as the instant it is. HR types "17:00" for
 * the employee's day; the punch is stored as an instant, so the zone decides which one.
 */
const offsetMinutes = (instant: Date, zone: string): number => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  const value = (type: string): number =>
    Number(parts.find((part) => part.type === type)?.value ?? '0');
  const asUtc = Date.UTC(
    value('year'),
    value('month') - 1,
    value('day'),
    value('hour'),
    value('minute'),
    value('second'),
  );
  return Math.round((asUtc - instant.getTime()) / 60_000);
};

export const instantAt = (date: string, time: string, zone: string): Date | undefined => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
    return undefined;
  const wall = Date.parse(`${date}T${time}:00Z`);
  if (Number.isNaN(wall)) return undefined;
  let zoneName = zone;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
  } catch {
    zoneName = 'UTC';
  }
  // Twice, so a date near a clock change settles on the offset in force at that wall time.
  const first = wall - offsetMinutes(new Date(wall), zoneName) * 60_000;
  return new Date(wall - offsetMinutes(new Date(first), zoneName) * 60_000);
};

/** The wall-clock time of an instant in a zone, "HH:MM". */
export const wallTimeOf = (instant: Date | string, zone: string): string => {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(instant));
  } catch {
    return new Date(instant).toISOString().slice(11, 16);
  }
};
