import { beforeEach, describe, expect, it } from 'vitest';

import { inMemoryAttendanceStores } from './in-memory-definitions.js';
import {
  aConfiguredSchedule,
  ALL,
  anAssignedEmployment,
  ask,
  asActor,
  FakeEmployment,
  FakeLeave,
  harnessWithStores,
  send,
  testClock,
  TENANT_A,
  type Harness,
} from './attendance-test-harness.js';
import type { OwnAttendanceView } from './self-service-views.js';
import type { AttendanceAudiencePort } from './attendance-audience-port.js';
import type { CorrectionAffected } from './correction.use-case.js';

/**
 * An employee asks HR to fix a missed punch (owner, 10 Dec 2026), and no punching offline.
 *
 * Proved through the dispatcher: the employee's employment comes only from the audience port,
 * nothing changes until somebody else in HR approves, and the limits hold.
 */
describe('Asking HR to fix a missed punch (self-service)', () => {
  beforeEach(() => {
    testClock.reset();
  });

  const audienceOf = (employmentId: string | undefined): AttendanceAudiencePort => ({
    ownEmployment: () => Promise.resolve(employmentId),
  });

  const EMPLOYEE = 'user:employee-0001';
  const HR = 'user:hr-officer-01';

  const setUp = () => {
    const stores = inMemoryAttendanceStores();
    const employment = new FakeEmployment();
    const leave = new FakeLeave();
    const admin = harnessWithStores(TENANT_A, stores, ALL, { employment, leave });
    const as = (own: string | undefined, granted: readonly string[] = ALL): Harness =>
      harnessWithStores(TENANT_A, stores, granted, {
        employment,
        leave,
        audience: audienceOf(own),
      });
    return { admin, as, stores };
  };

  const monday = new Date('2026-05-04T05:00:00Z'); // 08:00 in Riyadh.
  const tuesdayMorning = new Date('2026-05-05T05:00:00Z');

  const askCommand = (overrides: Record<string, unknown> = {}) => ({
    commandName: 'attendance.request-own-correction',
    attendanceDate: '2026-05-04',
    punchKind: 'clock_out',
    occurredAt: new Date('2026-05-04T14:00:00.000Z'),
    reason: 'My phone died at the end of the day.',
    ...overrides,
  });

  const failureOf = (result: { ok: boolean }): string => JSON.stringify(result);
  const idOf = (result: { ok: boolean; value?: unknown }): string =>
    (result as { value?: CorrectionAffected }).value?.correctionId ?? '';
  const statesOf = (result: { ok: boolean; value?: unknown }): readonly string[] =>
    ((result as { value?: OwnAttendanceView }).value?.ownRequests ?? []).map((one) => one.state);

  it('changes nothing until HR approves, then adds the punch and clears the alert', async () => {
    const { admin, as, stores } = setUp();

    const { mine } = await asActor(TENANT_A, EMPLOYEE, async () => {
      const configured = await aConfiguredSchedule(admin);
      const own = await anAssignedEmployment(admin, configured);
      testClock.value = monday;
      await send(as(own), {
        commandName: 'attendance.record-own-punch',
        kind: 'clock_in',
        clientKey: 'mine-in-0001',
      });
      return { mine: own };
    });

    testClock.value = tuesdayMorning;
    const asked = await asActor(TENANT_A, EMPLOYEE, () =>
      send<CorrectionAffected>(as(mine), askCommand({ employmentId: 'someone-else' })),
    );
    expect(asked.ok && asked.value.state).toBe('requested');

    const before = await asActor(TENANT_A, EMPLOYEE, () =>
      ask<OwnAttendanceView>(as(mine), { queryName: 'attendance.my-attendance' }),
    );
    expect(before.ok && before.value.missedPunches).toEqual([
      { attendanceDate: '2026-05-04', kind: 'missing_clock_out' },
    ]);
    expect(statesOf(before)).toEqual(['requested']);
    expect(before.ok && before.value.requestAllowance).toEqual({
      days: 7,
      perMonth: 5,
      usedThisMonth: 1,
    });

    // Nothing written to the punches, and the request is for the caller's own employment only.
    const events = await asActor(TENANT_A, EMPLOYEE, () =>
      stores.events.forDay({ tenantId: TENANT_A } as never, mine, '2026-05-04'),
    );
    expect(events.map((event) => event.kind)).toEqual(['clock_in']);

    const correctionId = idOf(asked);
    const decided = await asActor(TENANT_A, HR, () =>
      send<CorrectionAffected>(as('hr-own-employment'), {
        commandName: 'attendance.decide-correction',
        correctionId,
        approve: true,
        expectedVersion: 1,
      }),
    );
    expect(decided.ok && decided.value.state).toBe('applied');

    const after = await asActor(TENANT_A, EMPLOYEE, () =>
      ask<OwnAttendanceView>(as(mine), { queryName: 'attendance.my-attendance' }),
    );
    expect(after.ok && after.value.missedPunches).toEqual([]);
    expect(statesOf(after)).toEqual(['applied']);
    expect(JSON.stringify(after)).not.toContain(HR);
  });

  it('refuses the employee deciding their own request, and HR deciding their own day', async () => {
    const { admin, as } = setUp();

    const mine = await asActor(TENANT_A, EMPLOYEE, async () =>
      anAssignedEmployment(admin, await aConfiguredSchedule(admin)),
    );
    testClock.value = tuesdayMorning;
    const asked = await asActor(TENANT_A, EMPLOYEE, () =>
      send<CorrectionAffected>(as(mine), askCommand()),
    );
    const correctionId = idOf(asked);

    const self = await asActor(TENANT_A, EMPLOYEE, () =>
      send(as(mine), {
        commandName: 'attendance.decide-correction',
        correctionId,
        approve: true,
        expectedVersion: 1,
      }),
    );
    expect(self.ok).toBe(false);

    // Another sign-in whose own employment is the same day's: still refused.
    const ownDay = await asActor(TENANT_A, HR, () =>
      send(as(mine), {
        commandName: 'attendance.decide-correction',
        correctionId,
        approve: true,
        expectedVersion: 1,
      }),
    );
    expect(failureOf(ownDay)).toContain('correction_own_day');
  });

  it('refuses a decision when who the decider is cannot be read (review L-2)', async () => {
    const { admin, as, stores } = setUp();

    const mine = await asActor(TENANT_A, EMPLOYEE, async () =>
      anAssignedEmployment(admin, await aConfiguredSchedule(admin)),
    );
    testClock.value = tuesdayMorning;
    const asked = await asActor(TENANT_A, EMPLOYEE, () =>
      send<CorrectionAffected>(as(mine), askCommand()),
    );
    const outage = harnessWithStores(TENANT_A, stores, ALL, {
      employment: new FakeEmployment(),
      leave: new FakeLeave(),
      audience: {
        ownEmployment: () => Promise.resolve(undefined),
        ownEmploymentChecked: () => Promise.resolve(null),
      },
    });
    const decided = await asActor(TENANT_A, HR, () =>
      send(outage, {
        commandName: 'attendance.decide-correction',
        correctionId: idOf(asked),
        approve: true,
        expectedVersion: 1,
      }),
    );
    expect(failureOf(decided)).toContain('own_employment_unknown');
  });

  it('allows only the last seven days, past times, one open request per punch and five a month', async () => {
    const { admin, as } = setUp();

    const mine = await asActor(TENANT_A, EMPLOYEE, async () =>
      anAssignedEmployment(admin, await aConfiguredSchedule(admin)),
    );
    testClock.value = new Date('2026-05-12T05:00:00Z');
    const me = (command: { commandName: string } & Record<string, unknown>) =>
      asActor(TENANT_A, EMPLOYEE, () => send<CorrectionAffected>(as(mine), command));

    const old = await me(
      askCommand({ attendanceDate: '2026-05-04', occurredAt: new Date('2026-05-04T14:00:00Z') }),
    );
    expect(failureOf(old)).toContain('own_request_too_old');

    const future = await me(
      askCommand({ attendanceDate: '2026-05-12', occurredAt: new Date('2026-05-12T14:00:00Z') }),
    );
    expect(failureOf(future)).toContain('own_request_in_future');

    const offDay = await me(
      askCommand({ attendanceDate: '2026-05-10', occurredAt: new Date('2026-05-01T14:00:00Z') }),
    );
    expect(failureOf(offDay)).toContain('correction_time_outside_day');

    const days = ['2026-05-05', '2026-05-06', '2026-05-07'];
    const first = await me(
      askCommand({ attendanceDate: days[0], occurredAt: new Date(`${days[0]}T14:00:00Z`) }),
    );
    expect(first.ok).toBe(true);
    const again = await me(
      askCommand({ attendanceDate: days[0], occurredAt: new Date(`${days[0]}T14:30:00Z`) }),
    );
    expect(failureOf(again)).toContain('own_request_already_open');

    // Withdrawing does not give the request back to the month.
    const withdrawn = await me({
      commandName: 'attendance.withdraw-own-correction',
      correctionId: idOf(first),
      expectedVersion: 1,
    });
    expect(withdrawn.ok && withdrawn.value.state).toBe('withdrawn');

    for (const [date, kind] of [
      [days[0], 'clock_out'],
      [days[1], 'clock_out'],
      [days[1], 'clock_in'],
      [days[2], 'clock_out'],
    ] as const) {
      const sent = await me(
        askCommand({
          attendanceDate: date,
          punchKind: kind,
          occurredAt: new Date(`${date}T${kind === 'clock_in' ? '05' : '14'}:00:00Z`),
        }),
      );
      expect(sent.ok).toBe(true);
    }
    const sixth = await me(
      askCommand({
        attendanceDate: days[2],
        punchKind: 'clock_in',
        occurredAt: new Date(`${days[2]}T05:00:00Z`),
      }),
    );
    expect(failureOf(sixth)).toContain('own_request_monthly_limit');
  });

  it("cannot withdraw somebody else's request", async () => {
    const { admin, as } = setUp();

    const { mine, theirs } = await asActor(TENANT_A, EMPLOYEE, async () => {
      const configured = await aConfiguredSchedule(admin);
      return {
        mine: await anAssignedEmployment(admin, configured),
        theirs: await anAssignedEmployment(admin, configured),
      };
    });
    testClock.value = tuesdayMorning;
    const asked = await asActor(TENANT_A, EMPLOYEE, () =>
      send<CorrectionAffected>(as(mine), askCommand()),
    );
    const stranger = await asActor(TENANT_A, 'user:colleague-01', () =>
      send(as(theirs), {
        commandName: 'attendance.withdraw-own-correction',
        correctionId: idOf(asked),
        expectedVersion: 1,
      }),
    );
    expect(failureOf(stranger)).toContain('not_found');
  });

  it('refuses a punch saved offline and takes the server time, never the phone time', async () => {
    const { admin, as } = setUp();

    const mine = await asActor(TENANT_A, EMPLOYEE, async () =>
      anAssignedEmployment(admin, await aConfiguredSchedule(admin)),
    );
    testClock.value = monday;

    const offline = await asActor(TENANT_A, EMPLOYEE, () =>
      send(as(mine), {
        commandName: 'attendance.record-own-punch',
        kind: 'clock_in',
        clientKey: 'offline-0001',
        capturedOffline: true,
        reportedAt: new Date('2026-05-04T04:00:00Z'),
      }),
    );
    expect(failureOf(offline)).toContain('offline_punch_not_accepted');

    const online = await asActor(TENANT_A, EMPLOYEE, () =>
      send<{ occurredAt: Date }>(as(mine), {
        commandName: 'attendance.record-own-punch',
        kind: 'clock_in',
        clientKey: 'online-00001',
        reportedAt: new Date('2026-05-04T04:59:00Z'),
      }),
    );
    expect(online.ok && online.value.occurredAt.toISOString()).toBe(monday.toISOString());
  });
});
