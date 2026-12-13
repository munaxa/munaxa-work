import { describe, expect, it } from 'vitest';
import type { EmploymentView } from '@work/employment/contracts';
import type { LeaveCalendarEntryView } from '@work/leave/contracts';

import { partOfDay } from './home-board';
import { awayFrom, peopleFrom } from './home-more';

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
    const job = (extra: Partial<EmploymentView>): EmploymentView =>
      ({ status: 'active', startDate: '2024-01-01', ...extra }) as EmploymentView;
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
});
