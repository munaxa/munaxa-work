import { describe, expect, it } from 'vitest';

import { instantIn } from './time';
import { requestableDays } from './fix-requests';

/** A missed punch's time as the employee types it, read in their own attendance zone. */
describe('instantIn', () => {
  it('reads a wall-clock time in the zone, not in UTC', () => {
    expect(instantIn('2026-12-08', '17:05', 'Asia/Amman')).toBe('2026-12-08T14:05:00.000Z');
    expect(instantIn('2026-12-08', '08:00', 'UTC')).toBe('2026-12-08T08:00:00.000Z');
  });

  it('refuses a malformed day or time', () => {
    expect(instantIn('2026-13-08', '17:05', 'Asia/Amman')).toBeUndefined();
    expect(instantIn('2026-12-08', '25:00', 'Asia/Amman')).toBeUndefined();
  });

  it('offers today and the days before it, newest first', () => {
    expect(requestableDays('2026-12-10', 2)).toEqual(['2026-12-10', '2026-12-09', '2026-12-08']);
  });
});
