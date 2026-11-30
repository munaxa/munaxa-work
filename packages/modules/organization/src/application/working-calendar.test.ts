import { beforeEach, describe, expect, it } from 'vitest';
import { assertFailedWith, assertSucceeded } from '@work/testing';

import type { OrganizationCalendarView } from '../contracts/views.js';
import type { WorkingCalendarView } from './working-calendar-query.js';
import {
  JANUARY,
  TENANT_A,
  asTenant,
  ask,
  harnessFor,
  send,
  testClock,
  type Harness,
} from './organization-test-harness.js';

/**
 * The one working-week-and-holidays setting Leave counts against (walkthrough M-1).
 *
 * What matters is which calendar answers: the unit's own, then the nearest ancestor's, then the
 * tenant-wide one, and nothing invented when there is none.
 */

const bilingual = (en: string, ar: string): Record<string, string> => ({ en, ar });

const SUNDAY_TO_THURSDAY = [7, 1, 2, 3, 4];

const unitUnder = async (
  harness: Harness,
  unitTypeId: string,
  code: string,
  parentUnitId?: string,
): Promise<string> => {
  const unitId = assertSucceeded(
    await send<{ unitId: string }>(harness, {
      commandName: 'organization.create-unit',
      unitTypeId,
      code,
      name: bilingual(code, code),
      effectiveFrom: JANUARY,
    }),
  ).unitId;

  if (parentUnitId !== undefined) {
    assertSucceeded(
      await send(harness, {
        commandName: 'organization.place-unit',
        unitId,
        parentUnitId,
        effectiveFrom: JANUARY,
      }),
    );
  }
  return unitId;
};

const calendar = async (
  harness: Harness,
  code: string,
  workingDays: readonly number[],
  unitId?: string,
): Promise<string> =>
  assertSucceeded(
    await send<{ calendarId: string }>(harness, {
      commandName: 'organization.define-calendar',
      code,
      name: bilingual(code, code),
      timeZone: 'Asia/Amman',
      workingDays,
      effectiveFrom: JANUARY,
      ...(unitId === undefined ? {} : { unitId }),
    }),
  ).calendarId;

const week = async (harness: Harness, unitId?: string): Promise<WorkingCalendarView> =>
  assertSucceeded(
    await ask<WorkingCalendarView>(harness, {
      queryName: 'organization.working-calendar',
      // Sunday 6 to Saturday 12 December 2026.
      from: '2026-12-06',
      to: '2026-12-12',
      ...(unitId === undefined ? {} : { unitId }),
    }),
  );

const workedDates = (view: WorkingCalendarView): readonly string[] =>
  view.days.filter((day) => day.working).map((day) => day.onDate);

describe('the working calendar', () => {
  beforeEach(() => {
    testClock.reset();
  });

  it('answers the tenant-wide week, with a recorded holiday taken out', async () =>
    asTenant(TENANT_A, async () => {
      const harness = harnessFor(TENANT_A);
      const calendarId = await calendar(harness, 'JO', SUNDAY_TO_THURSDAY);

      assertSucceeded(
        await send(harness, {
          commandName: 'organization.record-calendar-day',
          calendarId,
          onDate: '2026-12-08',
          kind: 'holiday',
          name: bilingual('A holiday', 'عطلة'),
        }),
      );

      const view = await week(harness);

      expect(view.calendarId).toBe(calendarId);
      expect(workedDates(view)).toEqual(['2026-12-06', '2026-12-07', '2026-12-09', '2026-12-10']);
      expect(view.days.find((day) => day.onDate === '2026-12-08')?.kind).toBe('holiday');
      expect(view.days.find((day) => day.onDate === '2026-12-11')?.kind).toBe('rest');
    }));

  it('prefers the nearest calendar up the tree over the tenant-wide one', async () =>
    asTenant(TENANT_A, async () => {
      const harness = harnessFor(TENANT_A);
      const type = assertSucceeded(
        await send<{ unitTypeId: string }>(harness, {
          commandName: 'organization.define-unit-type',
          code: 'unit',
          name: bilingual('Unit', 'وحدة'),
          ordinal: 10,
        }),
      ).unitTypeId;
      const region = await unitUnder(harness, type, 'NORTH');
      const depot = await unitUnder(harness, type, 'DEPOT', region);

      await calendar(harness, 'TENANT', SUNDAY_TO_THURSDAY);
      const regional = await calendar(harness, 'SIX-DAY', [6, 7, 1, 2, 3, 4], region);

      const view = await week(harness, depot);

      expect(view.calendarId).toBe(regional);
      expect(workedDates(view)).toHaveLength(6);
    }));

  it('says there is no calendar rather than inventing a week', async () =>
    asTenant(TENANT_A, async () => {
      const view = await week(harnessFor(TENANT_A));

      expect(view.calendarId).toBeUndefined();
      expect(view.days).toEqual([]);
    }));

  it('refuses a reversed or over-long period', async () =>
    asTenant(TENANT_A, async () => {
      const harness = harnessFor(TENANT_A);

      for (const [from, to] of [
        ['2026-12-12', '2026-12-06'],
        ['2026-01-01', '2027-12-31'],
      ] as const) {
        assertFailedWith(
          await ask(harness, { queryName: 'organization.working-calendar', from, to }),
          'rejected',
        );
      }
    }));

  it('lists the calendars with their working week, so setup can tell one exists', async () =>
    asTenant(TENANT_A, async () => {
      const harness = harnessFor(TENANT_A);
      const calendarId = await calendar(harness, 'JO', SUNDAY_TO_THURSDAY);

      const listed = assertSucceeded(
        await ask<readonly OrganizationCalendarView[]>(harness, {
          queryName: 'organization.list-calendars',
        }),
      );

      expect(listed).toEqual([
        {
          id: calendarId,
          code: 'JO',
          name: bilingual('JO', 'JO'),
          timeZone: 'Asia/Amman',
          // Stored in weekday order, whatever order the week was given in.
          workingDays: [1, 2, 3, 4, 7],
          status: 'active',
          effectiveFrom: new Date('2026-01-01T00:00:00.000Z'),
          version: 1,
        },
      ]);
    }));
});
