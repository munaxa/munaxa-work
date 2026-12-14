import { describe, expect, it } from 'vitest';

import { leaveModule } from './leave-module.js';
import { LeavePermissions } from './leave-permissions.js';
import {
  ADMINISTRATOR,
  APPROVER,
  ask,
  attempt,
  configured,
  send,
  withOpeningBalance,
} from './leave-scenarios.js';
import type { Configured } from './leave-scenarios.js';
import type { LeaveBalanceView, LeaveTypeView } from '../contracts/views.js';

/**
 * Deleting a leave type (owner, 14 Dec 2026: "Add delete button to leave types"). The type is
 * retired: kept for what was already asked with it, refused for anything new.
 */

const DAY = 480;

const typeOf = async (c: Configured): Promise<LeaveTypeView | undefined> =>
  (
    await ask<{ items: readonly LeaveTypeView[] }>(c.harness, { queryName: 'leave.types' })
  ).items.find((type) => type.leaveTypeId === c.leaveTypeId);

const raise = (c: Configured, fromDate: string) =>
  attempt(c.harness, {
    commandName: 'leave.raise-request',
    employmentId: c.employmentId,
    leaveTypeId: c.leaveTypeId,
    fromDate,
    toDate: fromDate,
  });

const retire = async (c: Configured) => {
  const before = await typeOf(c);
  return attempt(c.harness, {
    commandName: 'leave.retire-type',
    leaveTypeId: c.leaveTypeId,
    expectedVersion: before?.version,
  });
};

describe('deleting a leave type', () => {
  it('retires it, keeps the requests already made, and takes no new ones', async () => {
    const c = await configured();
    await withOpeningBalance(c, 5 * DAY);
    await c.harness.as(ADMINISTRATOR, async () => {
      const earlier = await raise(c, '2026-06-15');
      expect(earlier.ok).toBe(true);

      expect((await retire(c)).ok).toBe(true);
      expect((await typeOf(c))?.status).toBe('superseded');

      const later = await raise(c, '2026-06-22');
      expect(later.ok).toBe(false);
      expect(later.ok ? '' : JSON.stringify(later.error)).toContain('leave_type_not_published');

      const { leaveRequestId } = earlier.ok
        ? (earlier.value as { leaveRequestId: string })
        : { leaveRequestId: '' };
      const kept = await ask<{ leaveRequestId: string }>(c.harness, {
        queryName: 'leave.request',
        leaveRequestId,
      });
      expect(kept.leaveRequestId).toBe(leaveRequestId);
    });
  });

  it('still sends and approves a request asked before the delete (review L-1)', async () => {
    const c = await configured();
    await withOpeningBalance(c, 5 * DAY);
    const leaveRequestId = await c.harness.as(ADMINISTRATOR, async () => {
      const { leaveRequestId: id } = await send<{ leaveRequestId: string }>(c.harness, {
        commandName: 'leave.raise-request',
        employmentId: c.employmentId,
        leaveTypeId: c.leaveTypeId,
        fromDate: '2026-06-15',
        toDate: '2026-06-15',
      });
      expect((await retire(c)).ok).toBe(true);
      const sent = await attempt(c.harness, {
        commandName: 'leave.submit-request',
        leaveRequestId: id,
        expectedVersion: 1,
      });
      expect(sent.ok).toBe(true);
      return id;
    });
    await c.harness.as(APPROVER, async () => {
      const waiting = await ask<{ version: number; state: string }>(c.harness, {
        queryName: 'leave.request',
        leaveRequestId,
      });
      const decided = await attempt(c.harness, {
        commandName: 'leave.decide-request',
        leaveRequestId,
        decision: 'approved',
        expectedVersion: waiting.version,
      });
      expect(decided.ok ? 'ok' : JSON.stringify(decided.error)).toBe('ok');
    });
  });

  it('stops new days from the delete day and keeps the days already earned (owner, 14 Dec)', async () => {
    // The clock stands at 15 June 2026, so the type is deleted on that day.
    const c = await configured({
      accrual: { accrualMethod: 'monthly', accrualAmountMinutes: 2 * DAY, prorationBasis: 'none' },
    });
    const month = (start: string, end: string) =>
      attempt(c.harness, {
        commandName: 'leave.run-accrual',
        leavePolicyId: c.leavePolicyId,
        periodStart: start,
        periodEnd: end,
      });
    const earned = async (): Promise<number> => {
      await send(c.harness, { commandName: 'leave.recalculate-balances' });
      const page = await ask<{ items: readonly LeaveBalanceView[] }>(c.harness, {
        queryName: 'leave.balances',
        employmentId: c.employmentId,
      });
      return page.items.reduce((sum, one) => sum + one.accruedMinutes, 0);
    };
    await c.harness.as(ADMINISTRATOR, async () => {
      expect((await month('2026-05-01', '2026-05-31')).ok).toBe(true);
      expect(await earned()).toBe(2 * DAY);

      expect((await retire(c)).ok).toBe(true);

      // The month it was deleted in began before the delete, so it is still given.
      expect((await month('2026-06-01', '2026-06-30')).ok).toBe(true);
      const july = await month('2026-07-01', '2026-07-31');
      expect(july.ok ? '' : JSON.stringify(july.error)).toContain('leave_type_deleted');
      expect(await earned()).toBe(4 * DAY);
    });
  });

  it('refuses to delete it twice', async () => {
    const c = await configured();
    await c.harness.as(ADMINISTRATOR, async () => {
      expect((await retire(c)).ok).toBe(true);
      expect((await retire(c)).ok).toBe(false);
    });
  });

  it('is behind leave.policy.manage, like changing a type', async () => {
    const c = await configured();
    const commands = leaveModule(c.harness.dependencies).commands ?? [];
    expect(commands.find((one) => one.commandName === 'leave.retire-type')?.permission).toBe(
      LeavePermissions.policyManage,
    );
  });
});
