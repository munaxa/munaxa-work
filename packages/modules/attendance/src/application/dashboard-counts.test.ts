import { describe, expect, it } from 'vitest';

import { dayCounts } from './attendance-queries.js';

/**
 * The overview's counts for one day (owner test, 10 Dec 2026: "Late 4" with one person expected,
 * "At work 0" for somebody who had clocked in).
 */
describe('the day counts on the attendance overview', () => {
  const clockedIn = {
    expectedMinutes: 480,
    firstInAt: new Date('2026-12-10T06:20:00Z'),
    workedMinutes: 0,
  };

  it('counts somebody who has clocked in as at work before their worked minutes are known', () => {
    expect(dayCounts([clockedIn], []).present).toBe(1);
  });

  it('counts a late day once, however many recalculations superseded its exception', () => {
    const late = [
      { attendanceDayId: 'd1', state: 'superseded' as const },
      { attendanceDayId: 'd1', state: 'superseded' as const },
      { attendanceDayId: 'd1', state: 'superseded' as const },
      { attendanceDayId: 'd1', state: 'open' as const },
    ];
    expect(dayCounts([clockedIn], late)).toEqual({ expected: 1, present: 1, late: 1 });
  });

  it('keeps a late day that HR resolved or waived, and drops one only superseded', () => {
    expect(
      dayCounts(
        [],
        [
          { attendanceDayId: 'd1', state: 'resolved' },
          { attendanceDayId: 'd2', state: 'waived' },
          { attendanceDayId: 'd3', state: 'superseded' },
        ],
      ).late,
    ).toBe(2);
  });
});
