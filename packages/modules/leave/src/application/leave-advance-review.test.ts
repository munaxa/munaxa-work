import { describe, expect, it } from 'vitest';

import { ALL_LEAVE_PERMISSIONS, LeavePermissions } from './leave-permissions.js';
import {
  ADMINISTRATOR,
  ask,
  attempt,
  configured,
  send,
  withOpeningBalance,
} from './leave-scenarios.js';
import type { Configured } from './leave-scenarios.js';

/**
 * Security review of the 7 Dec owner fixes: M-1 (a draft raised while there was room is weighed
 * again when it is sent), L-4 (days opened ahead end by themselves after 31 December) and L-5 (the
 * list of days opened ahead needs the permission that opens them).
 */

const DAY = 480;

const raise = async (c: Configured, day: string): Promise<string> => {
  const raised = await c.harness.as(ADMINISTRATOR, () =>
    send<{ leaveRequestId: string }>(c.harness, {
      commandName: 'leave.raise-request',
      employmentId: c.employmentId,
      leaveTypeId: c.leaveTypeId,
      fromDate: day,
      toDate: day,
    }),
  );

  return raised.leaveRequestId;
};

const submit = (c: Configured, leaveRequestId: string) =>
  c.harness.as(ADMINISTRATOR, () =>
    attempt(c.harness, { commandName: 'leave.submit-request', leaveRequestId, expectedVersion: 1 }),
  );

const openAhead = (c: Configured) =>
  c.harness.as(ADMINISTRATOR, () =>
    send(c.harness, {
      commandName: 'leave.open-advance',
      employmentId: c.employmentId,
      leaveTypeId: c.leaveTypeId,
      allowedMinutes: DAY,
      note: 'Family event, agreed with the manager',
    }),
  );

const listAhead = (c: Configured) =>
  c.harness.as(ADMINISTRATOR, () =>
    ask<{ items: readonly unknown[] }>(c.harness, { queryName: 'leave.advances' }),
  );

describe('review fixes for the balance floor', () => {
  it('weighs a draft again when it is sent, so two drafts cannot share one day', async () => {
    const c = await configured();

    await withOpeningBalance(c, DAY);

    const first = await raise(c, '2026-06-15');
    const second = await raise(c, '2026-06-22');

    expect((await submit(c, first)).ok).toBe(true);

    const refused = await submit(c, second);

    expect(refused.ok).toBe(false);
    expect(JSON.stringify(refused)).toContain('insufficient_balance');
  });

  it('ends days opened ahead after 31 December, and lets HR open them again', async () => {
    const c = await configured();

    await openAhead(c);
    expect((await listAhead(c)).items).toHaveLength(1);

    c.harness.clock.set(new Date('2027-01-02T09:00:00Z'));
    expect((await listAhead(c)).items).toHaveLength(0);

    await openAhead(c);
    expect((await listAhead(c)).items).toHaveLength(1);
  });

  it('shows the list of days opened ahead only to people who may open them', async () => {
    const c = await configured({
      permissions: ALL_LEAVE_PERMISSIONS.filter((one) => one !== LeavePermissions.adjust),
    });
    const refused = await c.harness.as(ADMINISTRATOR, () =>
      c.harness.dispatcher.ask({ queryName: 'leave.advances' } as never),
    );

    expect(refused.ok).toBe(false);
  });
});
