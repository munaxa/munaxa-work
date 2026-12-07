import { describe, expect, it } from 'vitest';

import { ADMINISTRATOR, attempt, configured, send, withOpeningBalance } from './leave-scenarios.js';
import type { Configured } from './leave-scenarios.js';

/**
 * Owner ask, 7 Dec 2026: "Reem had 1 day left and she was able to submit 3 days from next year's
 * leave." A leave type whose days come from a balance refuses a request bigger than what is left,
 * counting requests still waiting; HR may open days ahead for one person and type.
 */

const DAY = 480;

const raise = (c: Configured, fromDate: string, toDate: string) =>
  c.harness.as(ADMINISTRATOR, () =>
    attempt(c.harness, {
      commandName: 'leave.raise-request',
      employmentId: c.employmentId,
      leaveTypeId: c.leaveTypeId,
      fromDate,
      toDate,
    }),
  );

const submitted = async (c: Configured, fromDate: string, toDate: string): Promise<string> => {
  const raised = await raise(c, fromDate, toDate);

  if (!raised.ok) throw new Error(JSON.stringify(raised.error));

  const { leaveRequestId } = raised.value as { leaveRequestId: string };

  await c.harness.as(ADMINISTRATOR, () =>
    send(c.harness, { commandName: 'leave.submit-request', leaveRequestId, expectedVersion: 1 }),
  );
  return leaveRequestId;
};

const openAhead = (c: Configured, days: number) =>
  c.harness.as(ADMINISTRATOR, () =>
    send(c.harness, {
      commandName: 'leave.open-advance',
      employmentId: c.employmentId,
      leaveTypeId: c.leaveTypeId,
      allowedMinutes: days * DAY,
      note: 'Wedding, agreed with the manager',
    }),
  );

describe('the balance floor', () => {
  it('refuses three days against one day left', async () => {
    const c = await configured();

    await withOpeningBalance(c, DAY);

    const refused = await raise(c, '2026-06-15', '2026-06-17');

    expect(refused.ok).toBe(false);
    expect(JSON.stringify(refused)).toContain('insufficient_balance');
  });

  it('counts a request still waiting against what is left', async () => {
    const c = await configured();

    await withOpeningBalance(c, 2 * DAY);
    await submitted(c, '2026-06-15', '2026-06-15');

    expect((await raise(c, '2026-06-22', '2026-06-22')).ok).toBe(true);
    expect(JSON.stringify(await raise(c, '2026-06-29', '2026-06-30'))).toContain(
      'insufficient_balance',
    );
  });

  it('lets a person go below zero only as far as HR opened ahead for them', async () => {
    const c = await configured();

    await withOpeningBalance(c, DAY);
    await openAhead(c, 2);

    expect((await raise(c, '2026-06-15', '2026-06-17')).ok).toBe(true);
    expect(JSON.stringify(await raise(c, '2026-06-22', '2026-06-25'))).toContain(
      'exceeds_negative_balance_limit',
    );

    await c.harness.as(ADMINISTRATOR, () =>
      send(c.harness, {
        commandName: 'leave.close-advance',
        employmentId: c.employmentId,
        leaveTypeId: c.leaveTypeId,
      }),
    );
    expect(JSON.stringify(await raise(c, '2026-06-22', '2026-06-23'))).toContain(
      'insufficient_balance',
    );
  });

  it('keeps no floor for a type nobody was given days of, such as sick or unpaid leave', async () => {
    const c = await configured();

    expect((await raise(c, '2026-06-15', '2026-06-19')).ok).toBe(true);
  });

  it('keeps a floor the policy set itself', async () => {
    const c = await configured({ limits: { negativeBalanceLimitMinutes: 2 * DAY } });

    expect((await raise(c, '2026-06-15', '2026-06-16')).ok).toBe(true);
    expect(JSON.stringify(await raise(c, '2026-06-22', '2026-06-24'))).toContain(
      'exceeds_negative_balance_limit',
    );
  });

  it('refuses opening leave ahead without a note', async () => {
    const c = await configured();
    const refused = await c.harness.as(ADMINISTRATOR, () =>
      attempt(c.harness, {
        commandName: 'leave.open-advance',
        employmentId: c.employmentId,
        leaveTypeId: c.leaveTypeId,
        allowedMinutes: DAY,
        note: '  ',
      }),
    );

    expect(JSON.stringify(refused)).toContain('text_required');
  });
});
