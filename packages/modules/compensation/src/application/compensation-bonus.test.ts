import { describe, expect, it } from 'vitest';

import { harnessFor } from './compensation-test-harness.js';
import { ask, configure, jod, send, trySend } from './compensation-scenarios.js';
import type { PayrollPeriodView } from './payroll-query.js';

/**
 * A bonus (owner, 13 Dec 2026): HR records it, a second person approves it, and only then does
 * Payroll see it, taxed by its own component's treatment code.
 */

const JUNE = { periodStart: '2026-06-01', periodEnd: '2026-06-30' };

describe('a bonus that needs a second person', () => {
  it('waits for approval even where the plan needs none, and payroll does not see it until then', async () => {
    const harness = harnessFor();
    const configured = await configure(harness);

    const recorded = await harness.as('user:hr', () =>
      send<{ oneTimeId: string; approvalState: string }>(harness, {
        commandName: 'compensation.record-one-time',
        employmentId: configured.employmentId,
        componentId: configured.bonusId,
        amount: jod('750000'),
        payableOn: '2026-06-15',
        reasonCode: 'bonus',
        needsApproval: true,
      }),
    );
    expect(recorded.approvalState).toBe('pending');

    const before = await harness.as('user:hr', () =>
      ask<PayrollPeriodView>(harness, {
        queryName: 'compensation.payroll-period',
        employmentIds: [configured.employmentId],
        ...JUNE,
      }),
    );
    expect(before.items[0]?.currencies[0]?.oneTime ?? []).toHaveLength(0);

    const own = await harness.as('user:hr', () =>
      trySend(harness, {
        commandName: 'compensation.decide',
        subjectKind: 'one_time',
        subjectId: recorded.oneTimeId,
        decision: 'approved',
      }),
    );
    expect(own.ok).toBe(false);

    const decided = await harness.as('user:manager', () =>
      send<{ approvalState: string }>(harness, {
        commandName: 'compensation.decide',
        subjectKind: 'one_time',
        subjectId: recorded.oneTimeId,
        decision: 'approved',
      }),
    );
    expect(decided.approvalState).toBe('approved');

    const after = await harness.as('user:hr', () =>
      ask<PayrollPeriodView>(harness, {
        queryName: 'compensation.payroll-period',
        employmentIds: [configured.employmentId],
        ...JUNE,
      }),
    );
    const paid = after.items[0]?.currencies[0]?.oneTime ?? [];
    expect(paid).toHaveLength(1);
    // The bonus is taxed by its own component's treatment, not by a blank code.
    expect(paid[0]?.payrollTreatmentCode).not.toBe('');
  });

  it('leaves a refused bonus out of payroll', async () => {
    const harness = harnessFor();
    const configured = await configure(harness);
    const recorded = await harness.as('user:hr', () =>
      send<{ oneTimeId: string }>(harness, {
        commandName: 'compensation.record-one-time',
        employmentId: configured.employmentId,
        componentId: configured.bonusId,
        amount: jod('750000'),
        payableOn: '2026-06-15',
        reasonCode: 'bonus',
        needsApproval: true,
      }),
    );
    await harness.as('user:manager', () =>
      send(harness, {
        commandName: 'compensation.decide',
        subjectKind: 'one_time',
        subjectId: recorded.oneTimeId,
        decision: 'rejected',
      }),
    );
    const view = await harness.as('user:hr', () =>
      ask<PayrollPeriodView>(harness, {
        queryName: 'compensation.payroll-period',
        employmentIds: [configured.employmentId],
        ...JUNE,
      }),
    );
    expect(view.items[0]?.currencies[0]?.oneTime ?? []).toHaveLength(0);
  });
});
