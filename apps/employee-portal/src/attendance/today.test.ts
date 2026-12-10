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
  it('counts worked time without the break, up to now while still in', () => {
    const activity = todayActivity(
      [
        punch('clock_in', '07:00'),
        punch('break_start', '10:00'),
        punch('break_end', '10:30'),
        punch('clock_in', '06:00', '2026-12-09'),
      ],
      '2026-12-10',
      Date.parse('2026-12-10T12:00:00Z'),
    );

    expect(activity.state).toBe('in');
    expect(activity.workedMinutes).toBe(270);
    expect(activity.firstIn?.occurredAt).toBe('2026-12-10T07:00:00Z');
    expect(activity.punches).toHaveLength(3);
  });

  it('stops counting at the clock-out, and says nothing before the first punch', () => {
    expect(
      todayActivity(
        [punch('clock_in', '07:00'), punch('clock_out', '15:00')],
        '2026-12-10',
        Date.parse('2026-12-10T20:00:00Z'),
      ),
    ).toMatchObject({ state: 'out', workedMinutes: 480 });
    expect(todayActivity([], '2026-12-10', 0)).toMatchObject({ state: 'none', workedMinutes: 0 });
  });
});

describe('dayStatusOf', () => {
  const today = '2026-12-10';

  it('never calls a day with a clock-in absent', () => {
    const open = { firstInAt: '2026-12-10T07:11:00Z', absenceMinutes: 480 };

    expect(dayStatusOf(day({ attendanceDate: today, ...open }), today).key).toBe('atWork');
    expect(dayStatusOf(day({ attendanceDate: '2026-12-06', ...open }), today).key).toBe(
      'noClockOut',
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
