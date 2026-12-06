import { describe, expect, it } from 'vitest';

import { leaveModule } from './leave-module.js';
import { LeavePermissions } from './leave-permissions.js';
import { ADMINISTRATOR, attempt, ask, configured, send } from './leave-scenarios.js';
import type { LeavePolicyView, LeaveTypeView } from '../contracts/views.js';
import type { PoliciesView } from './definition-queries.js';

/**
 * Changing a published leave type and its rule (owner ask 6 Dec 2026: "leave types and policies
 * should be editable by admin or HR manager"). Only what is checked when a request is made can
 * change; the unit, accrual and carry-over stay frozen.
 */

const typeOf = async (
  c: Awaited<ReturnType<typeof configured>>,
): Promise<LeaveTypeView | undefined> =>
  (
    await ask<{ items: readonly LeaveTypeView[] }>(c.harness, { queryName: 'leave.types' })
  ).items.find((type) => type.leaveTypeId === c.leaveTypeId);

describe('changing a published leave type', () => {
  it('renames it and changes whether it asks for a document', async () => {
    const c = await configured();
    await c.harness.as(ADMINISTRATOR, async () => {
      const before = await typeOf(c);
      await send(c.harness, {
        commandName: 'leave.revise-type',
        leaveTypeId: c.leaveTypeId,
        expectedVersion: before?.version,
        name: { en: 'Annual leave', ar: 'إجازة سنوية' },
        requiresAttachment: true,
      });
      const after = await typeOf(c);

      expect(after?.name).toEqual({ en: 'Annual leave', ar: 'إجازة سنوية' });
      expect(after?.requiresAttachment).toBe(true);
      expect(after?.unit).toBe(before?.unit);
      expect(after?.status).toBe('published');
    });
  });

  it('refuses a name missing a language', async () => {
    const c = await configured();
    await c.harness.as(ADMINISTRATOR, async () => {
      const before = await typeOf(c);
      const blank = await attempt(c.harness, {
        commandName: 'leave.revise-type',
        leaveTypeId: c.leaveTypeId,
        expectedVersion: before?.version,
        name: { en: 'Annual', ar: '' },
      });
      expect(blank.ok).toBe(false);
    });
  });

  it('is behind leave.policy.manage, which only the admin and the HR manager hold', async () => {
    const c = await configured();
    const commands = leaveModule(c.harness.dependencies).commands ?? [];
    const permissionOf = (name: string): string | undefined =>
      commands.find((handler) => handler.commandName === name)?.permission;

    expect(permissionOf('leave.revise-type')).toBe(LeavePermissions.policyManage);
    expect(permissionOf('leave.revise-policy-limits')).toBe(LeavePermissions.policyManage);
  });

  it('lets whoever sets leave up list types and rules without reading anybody leave', async () => {
    const c = await configured();
    const queries = leaveModule(c.harness.dependencies).queries ?? [];
    const permissionOf = (name: string): string | undefined =>
      queries.find((handler) => handler.queryName === name)?.permission;

    expect(permissionOf('leave.setup-types')).toBe(LeavePermissions.policyManage);
    expect(permissionOf('leave.setup-policies')).toBe(LeavePermissions.policyManage);
    await c.harness.as(ADMINISTRATOR, async () => {
      const types = await ask<{ items: readonly LeaveTypeView[] }>(c.harness, {
        queryName: 'leave.setup-types',
      });
      expect(types.items.some((type) => type.leaveTypeId === c.leaveTypeId)).toBe(true);
      const rules = await ask<PoliciesView>(c.harness, { queryName: 'leave.setup-policies' });
      expect(rules.items.some((rule) => rule.leavePolicyId === c.leavePolicyId)).toBe(true);
    });
  });
});

const policyOf = async (
  c: Awaited<ReturnType<typeof configured>>,
): Promise<LeavePolicyView | undefined> =>
  (await ask<PoliciesView>(c.harness, { queryName: 'leave.policies' })).items.find(
    (one) => one.leavePolicyId === c.leavePolicyId,
  );

const reviseLimits = (
  c: Awaited<ReturnType<typeof configured>>,
  expectedVersion: number | undefined,
  limits: Record<string, number | null>,
): Promise<unknown> =>
  send(c.harness, {
    commandName: 'leave.revise-policy-limits',
    leavePolicyId: c.leavePolicyId,
    expectedVersion,
    limits,
  });

describe('changing the limits of a published rule', () => {
  it('sets and keeps limits, and leaves accrual alone', async () => {
    const c = await configured();
    await c.harness.as(ADMINISTRATOR, async () => {
      const before = await policyOf(c);
      await reviseLimits(c, before?.version, {
        maximumPerRequestMinutes: 4800,
        minimumNoticeDays: 3,
      });
      const after = await policyOf(c);

      expect(after?.limits).toMatchObject({ maximumPerRequestMinutes: 4800, minimumNoticeDays: 3 });
      expect(after?.accrualMethod).toBe(before?.accrualMethod);
      expect(after?.status).toBe('published');
    });
  });

  it('removes a cap given null, keeping the others', async () => {
    const c = await configured();
    await c.harness.as(ADMINISTRATOR, async () => {
      await reviseLimits(c, (await policyOf(c))?.version, {
        maximumPerRequestMinutes: 4800,
        minimumNoticeDays: 3,
      });
      await reviseLimits(c, (await policyOf(c))?.version, { maximumPerRequestMinutes: null });
      const cleared = await policyOf(c);

      expect(cleared?.limits?.maximumPerRequestMinutes).toBeUndefined();
      expect(cleared?.limits?.minimumNoticeDays).toBe(3);
    });
  });

  it('refuses a negative limit', async () => {
    const c = await configured();
    await c.harness.as(ADMINISTRATOR, async () => {
      const refused = await attempt(c.harness, {
        commandName: 'leave.revise-policy-limits',
        leavePolicyId: c.leavePolicyId,
        expectedVersion: 2,
        limits: { maximumPerYearMinutes: -1 },
      });
      expect(refused.ok).toBe(false);
    });
  });
});
