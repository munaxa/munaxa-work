import { describe, expect, it } from 'vitest';

import { harnessFor, type Harness } from './compensation-test-harness.js';
import { ask, configure, jod, send } from './compensation-scenarios.js';
import type { PayrollPeriodView } from './payroll-query.js';

/**
 * Payroll pays only approved recurring pay (review 13 Dec 2026, H-1). A raise that is waiting for
 * its approver, or that the approver refused, must not be paid, and the person keeps the pay that
 * was approved before it, for the whole period.
 */

const JUNE = { periodStart: '2026-06-01', periodEnd: '2026-06-30' };

const june = async (harness: Harness, employmentId: string) => {
  const view = await ask<PayrollPeriodView>(harness, {
    queryName: 'compensation.payroll-period',
    employmentIds: [employmentId],
    ...JUNE,
  });
  return view.items[0]?.currencies[0]?.recurring ?? [];
};

/** An approved salary of 1,000 from January, then a raise to 1,200 from 15 June, still waiting. */
const raised = async () => {
  const harness = harnessFor();
  const configured = await configure(harness, { approvalRequired: true });
  const assigned = await harness.as('user:hr', () =>
    send<{ recurringId: string }>(harness, {
      commandName: 'compensation.assign-recurring',
      employmentId: configured.employmentId,
      componentId: configured.basicId,
      amount: jod('1000000'),
      effectiveFrom: '2026-01-01',
    }),
  );
  await harness.as('user:manager', () =>
    send(harness, {
      commandName: 'compensation.decide',
      subjectKind: 'recurring',
      subjectId: assigned.recurringId,
      decision: 'approved',
    }),
  );
  const raise = await harness.as('user:hr', () =>
    send<{ recurringId: string; approvalState: string }>(harness, {
      commandName: 'compensation.amend-recurring',
      recurringId: assigned.recurringId,
      amount: jod('1200000'),
      effectiveFrom: '2026-06-15',
      expectedVersion: 2,
    }),
  );
  return { harness, configured, raise };
};

const amounts = (lines: Awaited<ReturnType<typeof june>>): string[] =>
  lines.map(
    (line) => `${line.effectiveFrom}..${line.effectiveTo ?? ''}=${line.amount.amountMinor}`,
  );

describe('payroll pays only approved recurring pay (H-1)', () => {
  it('pays the approved salary, not a raise still waiting for approval', async () => {
    const { harness, configured, raise } = await raised();
    expect(raise.approvalState).toBe('pending');

    const lines = await harness.as('user:hr', () => june(harness, configured.employmentId));

    expect(amounts(lines).sort()).toEqual([
      '2026-01-01..2026-06-15=1000000',
      '2026-06-15..=1000000',
    ]);
  });

  it('keeps paying the approved salary after the raise is refused', async () => {
    const { harness, configured, raise } = await raised();
    await harness.as('user:manager', () =>
      send(harness, {
        commandName: 'compensation.decide',
        subjectKind: 'recurring',
        subjectId: raise.recurringId,
        decision: 'rejected',
      }),
    );

    const lines = await harness.as('user:hr', () => june(harness, configured.employmentId));

    expect(lines.every((line) => line.amount.amountMinor === '1000000')).toBe(true);
    expect(lines).toHaveLength(2);
  });

  it('pays the raise once it is approved', async () => {
    const { harness, configured, raise } = await raised();
    await harness.as('user:manager', () =>
      send(harness, {
        commandName: 'compensation.decide',
        subjectKind: 'recurring',
        subjectId: raise.recurringId,
        decision: 'approved',
      }),
    );

    const lines = await harness.as('user:hr', () => june(harness, configured.employmentId));

    expect(amounts(lines).sort()).toEqual([
      '2026-01-01..2026-06-15=1000000',
      '2026-06-15..=1200000',
    ]);
  });

  it('pays nothing for a first salary still waiting for approval', async () => {
    const harness = harnessFor();
    const configured = await configure(harness, { approvalRequired: true });
    await harness.as('user:hr', () =>
      send(harness, {
        commandName: 'compensation.assign-recurring',
        employmentId: configured.employmentId,
        componentId: configured.basicId,
        amount: jod('1000000'),
        effectiveFrom: '2026-01-01',
      }),
    );

    const lines = await harness.as('user:hr', () => june(harness, configured.employmentId));

    expect(lines).toHaveLength(0);
  });
});
