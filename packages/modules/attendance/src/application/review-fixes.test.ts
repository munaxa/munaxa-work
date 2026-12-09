import { beforeEach, describe, expect, it } from 'vitest';

import {
  aConfiguredSchedule,
  anAssignedEmployment,
  asActor,
  harnessFor,
  harnessWithStores,
  send,
  testClock,
  TENANT_A,
} from './attendance-test-harness.js';
import { punchAt, readDay } from './attendance-day-helpers.js';
import { inMemoryAttendanceStores } from './in-memory-definitions.js';

/**
 * The security review of the attendance audit fixes (9 Dec 2026): an employee's own "offline" punch
 * is believed for a day at most and always reviewed (H-1), nobody enters or imports their own
 * punches (M-1), and a correction's time belongs to its day (L-2).
 */
describe('Punch times nobody can set for themselves', () => {
  beforeEach(() => {
    testClock.reset();
  });

  const ownHarness = async (): Promise<{
    readonly own: ReturnType<typeof harnessWithStores>;
    readonly employmentId: string;
  }> => {
    const stores = inMemoryAttendanceStores();
    const setup = harnessWithStores(TENANT_A, stores);
    let employmentId = '';

    await asActor(TENANT_A, 'user:hr-officer', async () => {
      employmentId = await anAssignedEmployment(setup, await aConfiguredSchedule(setup));
    });
    setup.leave.noLeave();

    const own = harnessWithStores(TENANT_A, stores, undefined, {
      employment: setup.employment,
      leave: setup.leave,
      audience: { ownEmployment: () => Promise.resolve(employmentId) },
    });

    return { own, employmentId };
  };

  it('reviews an own offline punch taken at its own time, and refuses one older than a day', async () => {
    const { own, employmentId } = await ownHarness();

    await asActor(TENANT_A, 'user:employee', async () => {
      testClock.value = new Date('2026-05-04T08:00:00Z');
      const early = await send(own, {
        commandName: 'attendance.record-own-punch',
        kind: 'clock_in',
        clientKey: 'key-in-0001',
        capturedOffline: true,
        reportedAt: punchAt('08:00'),
      });

      expect(early.ok).toBe(true);
      await send(own, { commandName: 'attendance.recalculate' });

      const day = await readDay(own, employmentId);
      const review = day.exceptions.find(
        (one) => one.kind === 'clock_skew' && one.severity === 'blocking',
      );

      expect(review?.minutes).toBe(180);

      testClock.value = new Date('2026-05-06T08:00:00Z');
      const tooOld = await send(own, {
        commandName: 'attendance.record-own-punch',
        kind: 'clock_out',
        clientKey: 'key-out-0001',
        capturedOffline: true,
        reportedAt: punchAt('17:00'),
      });

      expect(JSON.stringify(tooOld)).toContain('event_too_old');
    });
  });

  it('refuses a manual or imported punch for one’s own employment', async () => {
    const { own, employmentId } = await ownHarness();

    await asActor(TENANT_A, 'user:hr-officer', async () => {
      const manual = await send(own, {
        commandName: 'attendance.record-event',
        employmentId,
        kind: 'clock_in',
        source: 'manual',
        reportedAt: punchAt('08:00'),
      });
      const imported = await send<{ failures: readonly { reason: string }[] }>(own, {
        commandName: 'attendance.import-events',
        rows: [{ employmentId, kind: 'clock_in', reportedAt: punchAt('08:00') }],
      });

      expect(JSON.stringify(manual)).toContain('own_punch_after_the_fact');
      expect(imported.ok && imported.value.failures[0]?.reason).toContain(
        'own_punch_after_the_fact',
      );
    });
  });

  it('refuses a correction whose time is not on the day it is filed under', async () => {
    const harness = harnessFor(TENANT_A);

    await asActor(TENANT_A, 'user:hr-officer', async () => {
      const employmentId = await anAssignedEmployment(harness, await aConfiguredSchedule(harness));
      const correction = {
        commandName: 'attendance.correct-directly',
        employmentId,
        attendanceDate: '2026-05-04',
        kind: 'add_event',
        proposedKind: 'clock_out',
        reasonCode: 'forgot',
        justification: 'Left at the usual time.',
      };

      const wrongDay = await send(harness, {
        ...correction,
        proposedOccurredAt: punchAt('17:00', '2026-05-07'),
      });
      const nextMorning = await send(harness, {
        ...correction,
        proposedOccurredAt: punchAt('06:00', '2026-05-05'),
      });

      expect(JSON.stringify(wrongDay)).toContain('correction_time_outside_day');
      expect(nextMorning.ok).toBe(true);
    });
  });
});
