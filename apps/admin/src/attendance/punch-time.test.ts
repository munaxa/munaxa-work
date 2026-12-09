import { describe, expect, it } from 'vitest';

import { instantAt, wallTimeOf } from './punch-time';

describe('a punch time HR types', () => {
  it('is the instant of that wall clock in the day’s zone', () => {
    expect(instantAt('2026-12-09', '08:00', 'Asia/Amman')?.toISOString()).toBe(
      '2026-12-09T05:00:00.000Z',
    );
    expect(instantAt('2026-12-09', '17:30', 'UTC')?.toISOString()).toBe('2026-12-09T17:30:00.000Z');
  });

  it('refuses a malformed time', () => {
    expect(instantAt('2026-12-09', '25:00', 'UTC')).toBeUndefined();
    expect(instantAt('2026-12-9', '08:00', 'UTC')).toBeUndefined();
  });

  it('reads back the wall clock', () => {
    expect(wallTimeOf('2026-12-09T05:00:00.000Z', 'Asia/Amman')).toBe('08:00');
  });
});
