import { describe, expect, it } from 'vitest';

import { leaveModule } from './leave-module.js';
import { LeavePermissions } from './leave-permissions.js';
import { ADMINISTRATOR, ask, attempt, configured, withOpeningBalance } from './leave-scenarios.js';
import type { Configured } from './leave-scenarios.js';
import type { LeaveTypeView } from '../contracts/views.js';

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
