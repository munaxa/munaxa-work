import { Dispatcher } from '@work/kernel';
import { describe, expect, it } from 'vitest';

import { leaveModule } from './leave-module.js';

import { LeavePermissions } from './leave-permissions.js';
import { ADMINISTRATOR, ask, attempt, configured, send } from './leave-scenarios.js';
import type { StepTimeLimitView } from './step-time-limits.js';

/**
 * Each flow's step time limit (owner, 13 Dec 2026): HR sets, changes and removes it on a leave type
 * or a claim type of this company; it is a target only, read back as configuration.
 */

const limits = async (harness: Awaited<ReturnType<typeof configured>>['harness']) =>
  (
    await harness.as(ADMINISTRATOR, () =>
      ask<{ items: readonly StepTimeLimitView[] }>(harness, {
        queryName: 'leave.step-time-limits',
      }),
    )
  ).items;

describe('leave.set-step-time-limit', () => {
  it('sets, changes and removes a leave type’s limit', async () => {
    const { harness, leaveTypeId } = await configured();
    const set = (hours: number | null) =>
      harness.as(ADMINISTRATOR, () =>
        send(harness, {
          commandName: 'leave.set-step-time-limit',
          subjectKind: 'leave_type',
          subjectId: leaveTypeId,
          hours,
        }),
      );

    await set(48);
    expect(await limits(harness)).toEqual([
      { subjectKind: 'leave_type', subjectId: leaveTypeId, hours: 48 },
    ]);
    await set(24);
    expect((await limits(harness)).map((one) => one.hours)).toEqual([24]);
    await set(null);
    expect(await limits(harness)).toEqual([]);
  });

  it('sets a claim type’s limit', async () => {
    const { harness } = await configured();
    await harness.as(ADMINISTRATOR, () =>
      send(harness, { commandName: 'leave.add-usual-claim-types' }),
    );
    const types = await harness.as(ADMINISTRATOR, () =>
      ask<readonly { claimTypeId: string }[]>(harness, { queryName: 'leave.claim-types' }),
    );
    const claimTypeId = types[0]?.claimTypeId ?? '';
    await harness.as(ADMINISTRATOR, () =>
      send(harness, {
        commandName: 'leave.set-step-time-limit',
        subjectKind: 'claim_type',
        subjectId: claimTypeId,
        hours: 72,
      }),
    );
    expect(await limits(harness)).toEqual([
      { subjectKind: 'claim_type', subjectId: claimTypeId, hours: 72 },
    ]);
  });

  it('refuses an unknown flow, a wrong kind, a bad number, and a caller without the right', async () => {
    const { harness, leaveTypeId } = await configured();
    const tryWith = (command: Record<string, unknown>) =>
      harness.as(ADMINISTRATOR, () =>
        attempt(harness, { commandName: 'leave.set-step-time-limit', ...command }),
      );

    const unknown = await tryWith({
      subjectKind: 'claim_type',
      subjectId: leaveTypeId,
      hours: 8,
    });
    expect(unknown.ok ? undefined : unknown.error.kind).toBe('not_found');
    for (const bad of [
      { subjectKind: 'payroll', subjectId: leaveTypeId, hours: 8 },
      { subjectKind: 'leave_type', subjectId: leaveTypeId, hours: 0 },
      { subjectKind: 'leave_type', subjectId: leaveTypeId, hours: 1.5 },
      { subjectKind: 'leave_type', subjectId: leaveTypeId, hours: 8761 },
    ]) {
      expect((await tryWith(bad)).ok).toBe(false);
    }
    expect(await limits(harness)).toEqual([]);

    const reader = new Dispatcher({
      holds: (permission) => Promise.resolve(permission === LeavePermissions.read),
    });
    for (const handler of leaveModule(harness.dependencies).commands ?? []) {
      reader.registerCommand(handler);
    }
    const refused = await harness.as(ADMINISTRATOR, () =>
      reader.send({
        commandName: 'leave.set-step-time-limit',
        subjectKind: 'leave_type',
        subjectId: leaveTypeId,
        hours: 8,
      } as never),
    );
    expect(refused.ok ? undefined : refused.error.kind).toBe('forbidden');
  });
});
