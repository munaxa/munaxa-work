import { describe, expect, it } from 'vitest';

import { instant } from './exact';

/** Owner test, 10 Dec 2026: a punch at 09:00 in Amman showed as 06:00 (the time in UTC). */
describe('a punch time on the admin', () => {
  it("shows the clock as it read in the day's zone", () => {
    expect(instant('2026-12-10T06:00:00Z', 'en', 'Asia/Amman')).toContain('09:00');
  });

  it("uses the company's zone when the day names none", () => {
    expect(instant('2026-12-10T06:00:00Z', 'en')).toContain('09:00');
  });

  it("falls back to the company's zone for a zone that does not exist", () => {
    expect(instant('2026-12-10T06:00:00Z', 'en', 'Not/AZone')).toContain('09:00');
  });
});
