import { describe, expect, it } from 'vitest';

import { ADMIN, APPROVER, calculated, configured, type Configured } from './payroll-scenarios.js';
import { ask, attempt, send } from './payroll-test-harness.js';
import type { PayrollRunView } from '../contracts/views.js';
import { paysThePeriod, type PayrollRunState } from '../domain/payroll-run.js';

/**
 * A month is paid once (independent payroll audit, 9 Dec 2026, N-1 and N-2).
 *
 * Before this, pressing "Calculate" on a period whose run was already finalized created a
 * `correction` run that recalculated everyone in full and finalized into a second payment. And a
 * reversal was written as a draft run: the next "Calculate" filled it with positive lines and paid
 * the month again. Both were proven in this same harness.
 */

const approveAndFinalize = async (configuration: Configured, payrollRunId: string) => {
  await configuration.harness.as(APPROVER, () =>
    send(configuration.harness, { commandName: 'payroll.approve', payrollRunId }),
  );
  return configuration.harness.as(ADMIN, () =>
    send(configuration.harness, { commandName: 'payroll.finalize', payrollRunId }),
  );
};

const calculateAgain = (configuration: Configured, payrollRunId?: string) =>
  configuration.harness.as(ADMIN, () =>
    attempt(configuration.harness, {
      commandName: 'payroll.calculate',
      payrollPeriodId: configuration.payrollPeriodId,
      ...(payrollRunId === undefined ? {} : { payrollRunId }),
    }),
  );

const runsOf = async (configuration: Configured) =>
  (
    await configuration.harness.as(ADMIN, () =>
      ask<{ items: readonly PayrollRunView[] }>(configuration.harness, {
        queryName: 'payroll.runs',
      }),
    )
  ).items;

describe('a month is paid once', () => {
  it('refuses to calculate a period a finalized run already paid, and opens no second run', async () => {
    const configuration = await configured();
    const first = await calculated(configuration);
    await approveAndFinalize(configuration, first.payrollRunId);

    const again = await calculateAgain(configuration);

    expect(again).toEqual({
      ok: false,
      error: { kind: 'conflict', reason: 'period_already_paid' },
    });
    expect((await runsOf(configuration)).map((run) => [run.runKind, run.status])).toEqual([
      ['regular', 'finalized'],
    ]);
  });

  it('records a reversal as a finished run with no pay, then lets a correction replace the month', async () => {
    const configuration = await configured();
    const first = await calculated(configuration);
    await approveAndFinalize(configuration, first.payrollRunId);

    const reversed = await configuration.harness.as(ADMIN, () =>
      send<{ reversalRunId: string }>(configuration.harness, {
        commandName: 'payroll.reverse-run',
        payrollRunId: first.payrollRunId,
        reasonCode: 'incorrect-input',
      }),
    );
    const reversal = (await runsOf(configuration)).find(
      (run) => run.payrollRunId === reversed.reversalRunId,
    );

    // Finished, attributed, and empty: nothing to calculate, approve or pay.
    expect(reversal?.runKind).toBe('reversal');
    expect(reversal?.status).toBe('finalized');
    expect(reversal?.resultCount).toBe(0);
    expect(reversal?.finalizedBy).toBe(ADMIN);

    // Named directly, it is refused; it cannot be reversed either.
    expect(await calculateAgain(configuration, reversed.reversalRunId)).toEqual({
      ok: false,
      error: { kind: 'conflict', reason: 'run_is_reversal' },
    });
    const undo = await configuration.harness.as(ADMIN, () =>
      attempt(configuration.harness, {
        commandName: 'payroll.reverse-run',
        payrollRunId: reversed.reversalRunId,
        reasonCode: 'other',
      }),
    );
    expect(undo.ok).toBe(false);

    // "Calculate" now opens a correction run, never the reversal.
    const correction = await calculateAgain(configuration);
    const correctionId = correction.ok
      ? (correction.value as { payrollRunId: string }).payrollRunId
      : undefined;
    expect(correctionId).toBeDefined();
    expect(correctionId).not.toBe(reversed.reversalRunId);

    await approveAndFinalize(configuration, correctionId ?? '');
    const runs = await runsOf(configuration);
    const standing = runs.filter((run) => run.status === 'finalized' && run.runKind !== 'reversal');
    expect(standing.map((run) => run.runKind)).toEqual(['correction']);
  });

  it('counts a reversal run that was calculated and paid under the old code (review L-2)', () => {
    const record = { status: 'finalized', runKind: 'reversal', resultCount: 0 } as PayrollRunState;
    expect(paysThePeriod(record)).toBe(false);
    expect(paysThePeriod({ ...record, resultCount: 3 })).toBe(true);
    expect(paysThePeriod({ ...record, runKind: 'regular', status: 'reversed' })).toBe(false);
  });
});
