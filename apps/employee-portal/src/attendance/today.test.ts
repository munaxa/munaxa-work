import { describe, expect, it } from 'vitest';

import { dayStatusOf, monthFigures, todayActivity } from './today';
import type { OwnDay, OwnPunch } from './views';

const punch = (kind: string, time: string, date = '2026-12-10'): OwnPunch => ({
  kind,
  occurredAt: `${date}T${time}:00Z`,
  attendanceDate: date,
});

const day = (over: Partial<OwnDay> & Pick<OwnDay, 'attendanceDate'>): OwnDay => ({
  dayKind: 'working',
  state: 'calculated',
  expectedMinutes: 480,
  workedMinutes: 0,
  absenceMinutes: 0,
  leaveState: 'none',
  leaveMinutes: 0,
  ...over,
});

describe('todayActivity', () => {
  it('counts worked time without the break, and nothing for a stretch still open (owner, 15 Dec 2026)', () => {
    const activity = todayActivity(
      [
        punch('clock_in', '07:00'),
        punch('break_start', '10:00'),
        punch('break_end', '10:30'),
        punch('clock_in', '06:00', '2026-12-09'),
      ],
      '2026-12-10',
    );

    expect(activity.state).toBe('in');
    // First in, last out (owner, 22 Dec 2026): one clock punch has no end yet, as on the server.
    expect(activity.workedMinutes).toBe(0);
    expect(activity.firstIn?.occurredAt).toBe('2026-12-10T07:00:00Z');
    expect(activity.punches).toHaveLength(3);
  });

  it('stops counting at the clock-out, and says nothing before the first punch', () => {
    expect(
      todayActivity([punch('clock_in', '07:00'), punch('clock_out', '15:00')], '2026-12-10'),
    ).toMatchObject({ state: 'out', workedMinutes: 480 });
    expect(todayActivity([], '2026-12-10')).toMatchObject({ state: 'none', workedMinutes: 0 });
  });

  it('runs from the first punch to the last, whichever button was pressed (owner, 22 Dec 2026)', () => {
    expect(
      todayActivity([punch('clock_in', '07:00'), punch('clock_in', '15:00')], '2026-12-10'),
    ).toMatchObject({ workedMinutes: 480 });
    expect(
      todayActivity(
        [
          punch('clock_in', '07:00'),
          punch('clock_out', '09:00'),
          punch('clock_in', '10:00'),
          punch('clock_out', '15:00'),
        ],
        '2026-12-10',
      ),
    ).toMatchObject({ state: 'out', workedMinutes: 480 });
    expect(todayActivity([punch('clock_in', '07:00')], '2026-12-10')).toMatchObject({
      workedMinutes: 0,
    });
  });

  it('ends at the last clock punch, not at a later break punch (review L-2)', () => {
    expect(
      todayActivity(
        [punch('clock_in', '07:00'), punch('clock_out', '12:00'), punch('break_start', '13:00')],
        '2026-12-10',
      ),
    ).toMatchObject({ workedMinutes: 300 });
  });
});

describe('dayStatusOf', () => {
  const today = '2026-12-10';

  it('never calls a day with a clock-in absent', () => {
    const open = { firstInAt: '2026-12-10T07:11:00Z', absenceMinutes: 480 };

    expect(dayStatusOf(day({ attendanceDate: today, ...open }), today).key).toBe('atWork');
    expect(dayStatusOf(day({ attendanceDate: '2026-12-06', ...open }), today).key).toBe(
      'missingPunch',
    );
  });

  it('names worked, short, absent, leave and days off', () => {
    const done = { firstInAt: 'x', lastOutAt: 'y' };

    expect(
      dayStatusOf(day({ attendanceDate: '2026-12-01', ...done, workedMinutes: 480 }), today).key,
    ).toBe('worked');
    expect(
      dayStatusOf(
        day({ attendanceDate: '2026-12-08', ...done, workedMinutes: 168, absenceMinutes: 312 }),
        today,
      ).key,
    ).toBe('short');
    expect(dayStatusOf(day({ attendanceDate: '2026-12-07', absenceMinutes: 480 }), today).key).toBe(
      'absent',
    );
    expect(dayStatusOf(day({ attendanceDate: '2026-12-09', leaveMinutes: 480 }), today).key).toBe(
      'leave',
    );
    expect(dayStatusOf(day({ attendanceDate: '2026-12-05', dayKind: 'rest' }), today).key).toBe(
      'dayOff',
    );
    expect(dayStatusOf(day({ attendanceDate: today, absenceMinutes: 480 }), today).key).toBe(
      'noRecord',
    );
  });
});

describe('monthFigures', () => {
  it('adds up the month for the tiles', () => {
    const figures = monthFigures(
      [
        day({ attendanceDate: '2026-12-01', firstInAt: 'a', lastOutAt: 'b', workedMinutes: 500 }),
        day({
          attendanceDate: '2026-12-02',
          firstInAt: 'a',
          lastOutAt: 'b',
          workedMinutes: 100,
          absenceMinutes: 380,
        }),
        day({ attendanceDate: '2026-12-03', absenceMinutes: 480 }),
        day({ attendanceDate: '2026-12-04', dayKind: 'rest' }),
        day({ attendanceDate: '2026-12-11' }),
      ],
      '2026-12-10',
    );

    expect(figures).toEqual({
      workedDays: 2,
      workedMinutes: 600,
      absentDays: 1,
      shortDays: 1,
      workingDays: 3,
    });
  });
});

describe('missing punch (owner, 16 Dec 2026)', () => {
  const today = '2026-12-16';

  it('marks a past day with one punch, a clock-out before the clock-in, or a listed missed punch', () => {
    expect(
      dayStatusOf(day({ attendanceDate: '2026-12-14', lastOutAt: '2026-12-14T14:00:00Z' }), today)
        .key,
    ).toBe('missingPunch');
    expect(
      dayStatusOf(
        day({
          attendanceDate: '2026-12-15',
          firstInAt: '2026-12-15T14:00:52Z',
          lastOutAt: '2026-12-15T14:00:40Z',
          workedMinutes: 0,
        }),
        today,
      ).key,
    ).toBe('missingPunch');
    const both = {
      attendanceDate: '2026-12-13',
      firstInAt: '2026-12-13T05:00:00Z',
      lastOutAt: '2026-12-13T14:00:00Z',
      workedMinutes: 540,
    };
    expect(dayStatusOf(day(both), today).key).toBe('worked');
    expect(dayStatusOf(day(both), today, new Set(['2026-12-13'])).key).toBe('missingPunch');
  });

  it('does not call today missing while the person is still at work', () => {
    expect(
      dayStatusOf(day({ attendanceDate: today, firstInAt: '2026-12-16T05:00:00Z' }), today).key,
    ).toBe('atWork');
  });
});
