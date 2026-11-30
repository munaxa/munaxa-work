import { describe, expect, it } from 'vitest';
import {
  currentServiceGrant,
  err,
  runInContext,
  success,
  uuidV7,
  type HandlerFailure,
  type Query,
  type Result,
} from '@work/kernel';

import { LeaveWorkingCalendarDirectory } from './leave-calendar.js';
import type { Asking } from '../payroll/asking.js';

/** The calendar adapter: one read, under the calendar-read grant alone, and "no calendar" on failure. */

const asking = (
  answer: (query: Query) => Result<unknown, HandlerFailure>,
): Asking & { permits: string[][]; queries: Query[] } => {
  const permits: string[][] = [];
  const queries: Query[] = [];

  return {
    permits,
    queries,
    ask: <TResult>(query: Query) => {
      permits.push([...(currentServiceGrant()?.permits ?? [])]);
      queries.push(query);
      return Promise.resolve(answer(query) as Result<TResult, HandlerFailure>);
    },
  };
};

const inTenant = <TResult>(work: () => Promise<TResult>) =>
  runInContext({ tenantId: uuidV7(), correlationId: uuidV7(), actor: 'user:lina' }, work);

describe('the working calendar adapter', () => {
  it('asks for the unit’s calendar under organization.calendar.read and nothing else', async () => {
    const unitId = uuidV7();
    const dispatcher = asking(() =>
      success({
        calendarId: 'c',
        timeZone: 'Asia/Amman',
        workingDays: [7, 1, 2, 3, 4],
        days: [{ onDate: '2026-12-06', working: true, kind: 'working' }],
      }),
    );
    const calendar = await inTenant(() =>
      new LeaveWorkingCalendarDirectory(dispatcher).calendarFor(unitId, '2026-12-06', '2026-12-06'),
    );

    expect(calendar).toEqual({
      zone: 'Asia/Amman',
      workingDaysPerWeek: 5,
      days: [{ onDate: '2026-12-06', working: true, kind: 'working' }],
    });
    expect(dispatcher.permits).toEqual([['organization.calendar.read']]);
    expect(dispatcher.queries[0]).toMatchObject({
      queryName: 'organization.working-calendar',
      unitId,
    });
  });

  it('is "no calendar" when none applies, when refused, or when Organization throws', async () => {
    const answers = [
      () => success({ workingDays: [], days: [] }),
      () => err({ kind: 'forbidden', permission: 'organization.calendar.read' }),
      () => {
        throw new Error('down');
      },
    ];

    for (const answer of answers) {
      const directory = new LeaveWorkingCalendarDirectory(asking(answer as never));

      expect(
        await inTenant(() => directory.calendarFor(undefined, '2026-12-06', '2026-12-12')),
      ).toBeUndefined();
    }
  });
});
