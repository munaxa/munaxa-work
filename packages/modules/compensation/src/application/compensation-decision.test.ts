import { describe, expect, it } from 'vitest';

import { harnessFor, type Harness } from './compensation-test-harness.js';
import { configure, jod, send, trySend } from './compensation-scenarios.js';

/**
 * Who may decide, and when (security review 2 Dec, H-1 and M-1).
 *
 * A plan that requires two approvals requires two people: one approver pressing Approve twice must
 * not approve a change alone. And a change already approved or rejected is changed by a reversal or
 * a new change, never by a second decision that would skip the reversal's date rule.
 */

const pendingChange = async (harness: Harness, approvalsRequired: number): Promise<string> => {
  const configured = await configure(harness, { approvalRequired: true, approvalsRequired });
  const assigned = await harness.as('user:hr', () =>
    send<{ recurringId: string }>(harness, {
      commandName: 'compensation.assign-recurring',
      employmentId: configured.employmentId,
      componentId: configured.basicId,
      amount: jod('1000000'),
      effectiveFrom: '2026-01-01',
    }),
  );
  return assigned.recurringId;
};

const decide = (harness: Harness, actor: string, subjectId: string, decision: string) =>
  harness.as(actor, () =>
    trySend(harness, {
      commandName: 'compensation.decide',
      subjectKind: 'recurring',
      subjectId,
      decision,
    }),
  );

const refusal = (result: Awaited<ReturnType<typeof decide>>): string | undefined =>
  result.ok ? undefined : JSON.stringify(result.error);

describe('deciding a compensation change', () => {
  it('needs two different approvers where the plan requires two approvals', async () => {
    const harness = harnessFor();
    const subjectId = await pendingChange(harness, 2);

    const first = await decide(harness, 'user:manager', subjectId, 'approved');
    const again = await decide(harness, 'user:manager', subjectId, 'approved');
    const second = await decide(harness, 'user:director', subjectId, 'approved');

    expect(first.ok && (first.value as { approvalState: string }).approvalState).toBe('pending');
    expect(refusal(again)).toContain('compensation.rejection.already_decided_by_you');
    expect(second.ok && (second.value as { approvalState: string }).approvalState).toBe('approved');
  });

  it('refuses a decision on a change that is no longer pending', async () => {
    const harness = harnessFor();
    const subjectId = await pendingChange(harness, 1);

    expect((await decide(harness, 'user:manager', subjectId, 'approved')).ok).toBe(true);
    const late = await decide(harness, 'user:director', subjectId, 'rejected');

    expect(refusal(late)).toContain('compensation.rejection.decision_not_pending');
  });
});
