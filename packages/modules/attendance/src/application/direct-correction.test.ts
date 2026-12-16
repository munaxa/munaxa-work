import { beforeEach, describe, expect, it } from 'vitest';

import {
  aConfiguredSchedule,
  anAssignedEmployment,
  asActor,
  ask,
  harnessFor,
  harnessWithStores,
  send,
  testClock,
  TENANT_A,
  type Harness,
} from './attendance-test-harness.js';
import { punch, punchAt, readDay } from './attendance-day-helpers.js';
import { inMemoryAttendanceStores } from './in-memory-definitions.js';

/**
 * HR corrects a punch directly (owner, 9 Dec 2026): applied at once, recalculated, kept in the
 * history, and never on the corrector's own day.
 */
describe('HR corrects a punch directly', () => {
  beforeEach(() => {
    testClock.reset();
  });

  const start = async (harness: Harness): Promise<string> => {
    const configured = await aConfiguredSchedule(harness);
    return anAssignedEmployment(harness, configured);
  };

  it('adds a missing punch at once and recalculates the day', async () => {
    const harness = harnessFor(TENANT_A);

    await asActor(TENANT_A, 'user:hr-officer', async () => {
      const employmentId = await start(harness);

      await punch(harness, employmentId, 'clock_in', punchAt('08:00'));
      const added = await send<{ state: string; resultingEventId?: string }>(harness, {
        commandName: 'attendance.correct-directly',
        employmentId,
        attendanceDate: '2026-05-04',
        kind: 'add_event',
        proposedKind: 'clock_out',
        proposedOccurredAt: punchAt('17:00'),
        reasonCode: 'forgot',
        justification: 'Left through the loading bay; the supervisor confirmed 17:00.',
      });

      expect(added.ok && added.value.state).toBe('applied');
      const day = await readDay(harness, employmentId);
      expect(day.day.workedMinutes).toBe(540);

      const page = await harness.work.execute((tx) =>
        harness.stores.corrections.search(tx, { employmentId, limit: 10, offset: 0 }),
      );
      const row = page.items[0];
      expect(row?.appliedDirectly).toBe(true);
      expect(row?.decidedBy).toBe('user:hr-officer');
      expect(row?.requestedBy).toBe('user:hr-officer');
    });
  });

  it('finds corrections by the day they concern (owner test 16 Dec 2026)', async () => {
    const harness = harnessFor(TENANT_A);

    await asActor(TENANT_A, 'user:hr-officer', async () => {
      const employmentId = await start(harness);

      await punch(harness, employmentId, 'clock_in', punchAt('08:00'));
      await send(harness, {
        commandName: 'attendance.correct-directly',
        employmentId,
        attendanceDate: '2026-05-04',
        kind: 'add_event',
        proposedKind: 'clock_out',
        proposedOccurredAt: punchAt('17:00'),
        reasonCode: 'forgot',
        justification: 'Left through the loading bay; the supervisor confirmed 17:00.',
      });

      const totalFor = async (window: Record<string, string>): Promise<number | false> => {
        const found = await ask<{ total: number }>(harness, {
          queryName: 'attendance.search-corrections',
          employmentId,
          ...window,
        });
        return found.ok && found.value.total;
      };

      expect(await totalFor({ fromDate: '2026-05-04', toDate: '2026-05-04' })).toBe(1);
      expect(await totalFor({ fromDate: '2026-05-05' })).toBe(0);
      expect(await totalFor({ toDate: '2026-05-03' })).toBe(0);
      expect(await totalFor({})).toBe(1);
    });
  });

  it('moves a punch by superseding it, keeping the original', async () => {
    const harness = harnessFor(TENANT_A);

    await asActor(TENANT_A, 'user:hr-officer', async () => {
      const employmentId = await start(harness);
      const late = await punch(harness, employmentId, 'clock_in', punchAt('09:30'));

      await punch(harness, employmentId, 'clock_out', punchAt('17:00'));
      const moved = await send(harness, {
        commandName: 'attendance.correct-directly',
        employmentId,
        attendanceDate: '2026-05-04',
        kind: 'amend_event',
        targetEventId: late.eventId,
        proposedKind: 'clock_in',
        proposedOccurredAt: punchAt('08:00'),
        reasonCode: 'reader-offline',
        justification: 'Security logged the arrival at 08:00.',
      });

      expect(moved.ok).toBe(true);
      const day = await readDay(harness, employmentId);
      expect(day.day.workedMinutes).toBe(540);
      expect(day.events.some((one) => one.eventId === late.eventId)).toBe(true);
      expect(day.events.some((one) => one.supersedesEventId === late.eventId)).toBe(true);
    });
  });

  it('refuses one’s own day', async () => {
    const stores = inMemoryAttendanceStores();
    const setup = harnessWithStores(TENANT_A, stores);
    let employmentId = '';

    await asActor(TENANT_A, 'user:hr-officer', async () => {
      employmentId = await start(setup);
    });
    const own = harnessWithStores(TENANT_A, stores, undefined, {
      employment: setup.employment,
      leave: setup.leave,
      audience: { ownEmployment: () => Promise.resolve(employmentId) },
    });

    await asActor(TENANT_A, 'user:hr-officer', async () => {
      const refused = await send(own, {
        commandName: 'attendance.correct-directly',
        employmentId,
        attendanceDate: '2026-05-04',
        kind: 'add_event',
        proposedKind: 'clock_in',
        proposedOccurredAt: punchAt('08:00'),
        reasonCode: 'forgot',
        justification: 'My own late arrival.',
      });

      expect(refused.ok).toBe(false);
      expect(JSON.stringify(refused)).toContain('correction_own_day');
    });
  });

  it('is refused without the direct permission (a line manager)', async () => {
    const harness = harnessFor(TENANT_A, ['attendance.read', 'attendance.correct.approve']);

    await asActor(TENANT_A, 'user:manager', async () => {
      const refused = await send(harness, {
        commandName: 'attendance.correct-directly',
        employmentId: '0190a1b2-0000-7000-8000-000000000001',
        attendanceDate: '2026-05-04',
        kind: 'add_event',
        proposedKind: 'clock_in',
        proposedOccurredAt: punchAt('08:00'),
        reasonCode: 'forgot',
        justification: 'Should not be allowed.',
      });

      expect(refused.ok).toBe(false);
      expect(JSON.stringify(refused)).toContain('forbidden');
    });
  });
});
