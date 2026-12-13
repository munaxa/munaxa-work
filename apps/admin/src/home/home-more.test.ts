import { describe, expect, it, vi } from 'vitest';
import type { LeaveCalendarEntryView } from '@work/leave/contracts';

import { partOfDay } from './home-board';
import type { Employee } from '../reports/sources';

import { HOME_PROFILE_LIMIT, awayFrom, sharedRead } from './home-more';
import { missingFrom, openFrom, peopleFrom } from './home-people';

const day = (
  leaveRequestId: string,
  employmentId: string,
  onDate: string,
  leaveTypeId = 'annual',
): LeaveCalendarEntryView => ({
  employmentId,
  onDate,
  portion: 'full',
  minutes: 480,
  leaveTypeId,
  leaveRequestId,
  state: 'approved',
});

describe('Home: away this week and people (owner, 13 Dec 2026)', () => {
  const names = new Map([
    ['e-1', 'Hala Ahmad'],
    ['e-2', 'Mona Abbas'],
  ]);
  const types = new Map([
    ['annual', 'Annual leave'],
    ['sick', 'Sick leave'],
  ]);

  it('shows each request once, from its first to its last day, and counts today by type', () => {
    const away = awayFrom(
      [
        day('r-1', 'e-1', '2026-12-15'),
        day('r-1', 'e-1', '2026-12-13'),
        day('r-1', 'e-1', '2026-12-14'),
        day('r-2', 'e-2', '2026-12-13', 'sick'),
      ],
      names,
      types,
      '2026-12-13',
    );
    expect(away.entries).toEqual([
      {
        requestId: 'r-1',
        who: 'Hala Ahmad',
        type: 'Annual leave',
        from: '2026-12-13',
        to: '2026-12-15',
      },
      {
        requestId: 'r-2',
        who: 'Mona Abbas',
        type: 'Sick leave',
        from: '2026-12-13',
        to: '2026-12-13',
      },
    ]);
    expect(away.today).toBe(2);
    expect(away.todayByType).toEqual([
      { type: 'Annual leave', count: 1 },
      { type: 'Sick leave', count: 1 },
    ]);
  });

  it('counts employees, who joined and who leaves this month', () => {
    const job = (extra: Partial<Employee>): Employee =>
      ({ status: 'active', startDate: '2024-01-01', ...extra }) as Employee;
    expect(
      peopleFrom(
        [
          job({}),
          job({ startDate: '2026-12-01' }),
          job({ endDate: '2026-12-31' }),
          job({ status: 'ended', endDate: '2026-11-30' }),
          job({ status: 'draft', startDate: '2026-12-20' }),
        ],
        '2026-12-13',
      ),
    ).toEqual({ employees: 3, joined: 1, leaving: 1 });
  });

  it('greets by the time of day in Amman', () => {
    expect(partOfDay(new Date('2026-12-13T06:00:00Z'))).toBe('morning');
    expect(partOfDay(new Date('2026-12-13T11:00:00Z'))).toBe('afternoon');
    expect(partOfDay(new Date('2026-12-13T17:00:00Z'))).toBe('evening');
  });

  it('leaves open positions out when any unit could not be read (review 13 Dec L-1)', () => {
    const posture = {
      positionId: 'p',
      unitId: 'u',
      asOf: new Date(),
      approved: 3,
      filled: 1,
      vacant: 2,
    };
    expect(openFrom([[posture], [posture]])).toBe(4);
    expect(openFrom([[posture], undefined])).toBeUndefined();
  });

  it('reads no file when there are more people than Home reads (review 13 Dec M-1)', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const all = Array.from({ length: HOME_PROFILE_LIMIT + 1 }, (_, index) => ({
      employmentId: `e-${String(index)}`,
      personId: `p-${String(index)}`,
      status: 'active',
    })) as unknown as Employee[];
    const read = await sharedRead({ all, byEmployment: new Map(), cut: false });
    expect(read).toEqual({ profiles: new Map(), cut: true });
    expect(fetch).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('counts who is left out, and nothing when a batch failed or there are too many', async () => {
    const ids = Array.from({ length: 450 }, (_, index) => `e-${String(index)}`);
    const asked: number[] = [];
    const missing = await missingFrom(ids, (batch) => {
      asked.push(batch.length);
      return Promise.resolve(batch.filter((id) => id !== 'e-7' && id !== 'e-300'));
    });
    expect(missing).toBe(2);
    expect(asked).toEqual([200, 200, 50]);
    expect(
      await missingFrom(ids, (batch) => Promise.resolve(batch[0] === 'e-200' ? undefined : batch)),
    ).toBeUndefined();
    expect(
      await missingFrom(
        Array.from({ length: 1001 }, (_, index) => String(index)),
        () => Promise.resolve([]),
      ),
    ).toBeUndefined();
  });
});
