import { describe, expect, it } from 'vitest';

import { ADMIN, APPROVER, calculated, configured } from './payroll-scenarios.js';
import { ask, attempt, harnessFor, send } from './payroll-test-harness.js';
import type { PayrollResultView } from '../contracts/views.js';
import type { PayrollResultCheckView } from '../contracts/result-check-view.js';

/**
 * HR's "checked" tick on a pay run's employees (owner, 17 Dec 2026): saved per result, seen by
 * every reviewer, the first ticker kept; seen with the permission that shows the pay, ticked only by
 * people who approve payroll (review L-2).
 */

type Checks = { readonly items: readonly PayrollResultCheckView[] };

describe('checked ticks on a pay run', () => {
  it('ticks, shows the tick to another reviewer, keeps the first ticker, and takes it off', async () => {
    const configuration = await configured({ employments: 2 });
    const run = await calculated(configuration);
    const { harness } = configuration;
    const results = await harness.as(ADMIN, () =>
      ask<{ readonly items: readonly PayrollResultView[] }>(harness, {
        queryName: 'payroll.results',
        payrollRunId: run.payrollRunId,
      }),
    );
    const first = results.items[0];
    if (first === undefined) throw new Error('No result');

    await harness.as(ADMIN, () =>
      send(harness, {
        commandName: 'payroll.mark-result-checked',
        payrollResultId: first.payrollResultId,
        checked: true,
      }),
    );
    await harness.as(APPROVER, () =>
      send(harness, {
        commandName: 'payroll.mark-result-checked',
        payrollResultId: first.payrollResultId,
        checked: true,
      }),
    );

    const seen = await harness.as(APPROVER, () =>
      ask<Checks>(harness, { queryName: 'payroll.result-checks', payrollRunId: run.payrollRunId }),
    );
    expect(seen.items).toHaveLength(1);
    expect(seen.items[0]).toMatchObject({
      payrollResultId: first.payrollResultId,
      payrollRunId: run.payrollRunId,
      checkedBy: ADMIN,
    });

    await harness.as(APPROVER, () =>
      send(harness, {
        commandName: 'payroll.mark-result-checked',
        payrollResultId: first.payrollResultId,
        checked: false,
      }),
    );
    const after = await harness.as(ADMIN, () =>
      ask<Checks>(harness, { queryName: 'payroll.result-checks', payrollRunId: run.payrollRunId }),
    );
    expect(after.items).toHaveLength(0);
  });

  it('refuses a result that does not exist', async () => {
    const configuration = await configured({ employments: 1 });
    await calculated(configuration);
    const refused = await configuration.harness.as(ADMIN, () =>
      attempt(configuration.harness, {
        commandName: 'payroll.mark-result-checked',
        payrollResultId: '01930000-0000-7000-8000-000000000000',
        checked: true,
      }),
    );
    expect(refused.ok).toBe(false);
  });

  it('lets someone who sees pay but cannot approve payroll read the ticks, not tick (review L-2)', async () => {
    const harness = harnessFor({ permissions: ['payroll.read', 'payroll.read-result'] });
    const refused = await harness.as(ADMIN, () =>
      attempt(harness, {
        commandName: 'payroll.mark-result-checked',
        payrollResultId: '01930000-0000-7000-8000-000000000000',
        checked: true,
      }),
    );
    expect(refused.ok).toBe(false);
    const list = await harness.as(ADMIN, () =>
      harness.dispatcher.ask({
        queryName: 'payroll.result-checks',
        payrollRunId: '01930000-0000-7000-8000-000000000000',
      } as never),
    );
    expect(list.ok).toBe(true);
  });

  it('refuses a person who may not see pay', async () => {
    const harness = harnessFor({ permissions: ['payroll.read'] });
    const refused = await harness.as(ADMIN, () =>
      attempt(harness, {
        commandName: 'payroll.mark-result-checked',
        payrollResultId: '01930000-0000-7000-8000-000000000000',
        checked: true,
      }),
    );
    expect(refused.ok).toBe(false);
    const list = await harness.as(ADMIN, () =>
      harness.dispatcher.ask({
        queryName: 'payroll.result-checks',
        payrollRunId: '01930000-0000-7000-8000-000000000000',
      } as never),
    );
    expect(list.ok).toBe(false);
  });
});
