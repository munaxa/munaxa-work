import { describe, expect, it } from 'vitest';
import { uuidV7 } from '@work/kernel';

import { ADMIN, APPROVER, calculated, configured, type Configured } from './payroll-scenarios.js';
import { ask, harnessFor, send, tryAsk } from './payroll-test-harness.js';
import { PayrollPermissions } from './payroll-permissions.js';
import type { OwnPayslipView, OwnPayslipsView } from './self-service-queries.js';

/**
 * The employee's own payslips (employee portal). What matters is whose and which: only the
 * caller's own employment, resolved on the server, and only once the run is finalized.
 */

const EMPLOYEE = 'user:employee';

const finalized = async (configuration: Configured): Promise<string> => {
  const run = await calculated(configuration);
  const { harness } = configuration;

  await harness.as(APPROVER, () =>
    send(harness, { commandName: 'payroll.approve', payrollRunId: run.payrollRunId }),
  );
  await harness.as(ADMIN, () =>
    send(harness, { commandName: 'payroll.finalize', payrollRunId: run.payrollRunId }),
  );
  return run.payrollRunId;
};

const mine = (configuration: Configured): Promise<OwnPayslipsView> =>
  configuration.harness.as(EMPLOYEE, () =>
    ask<OwnPayslipsView>(configuration.harness, { queryName: 'payroll.my-payslips' }),
  );

describe('my payslips', () => {
  it('lists my finalized payslip and opens it with every line', async () => {
    const configuration = await configured();

    await finalized(configuration);
    configuration.harness.actingAsEmployment(configuration.employmentId);

    const list = await mine(configuration);

    expect(list.items).toHaveLength(1);
    expect(list.items[0]?.periodCode).toBe('2026-06');
    expect(list.items[0]?.net.amountMinor).toBe('1000000');

    const payslip = await configuration.harness.as(EMPLOYEE, () =>
      ask<OwnPayslipView>(configuration.harness, {
        queryName: 'payroll.my-payslip',
        payrollResultId: list.items[0]?.payrollResultId,
      }),
    );

    expect(payslip.net.amountMinor).toBe('1000000');
    expect(payslip.earnings.length).toBeGreaterThan(0);
    // The employee's view leaves out internal identifiers and the calculation digest.
    expect(payslip).not.toHaveProperty('employmentId');
    expect(payslip).not.toHaveProperty('snapshotDigest');
    expect(payslip.earnings[0]).not.toHaveProperty('sourceReference');
  });

  it('shows nothing before the run is finalized', async () => {
    const configuration = await configured();
    const run = await calculated(configuration);

    configuration.harness.actingAsEmployment(configuration.employmentId);
    expect((await mine(configuration)).items).toEqual([]);

    const results = await configuration.harness.as(ADMIN, () =>
      ask<{ items: readonly { payrollResultId: string }[] }>(configuration.harness, {
        queryName: 'payroll.results',
        payrollRunId: run.payrollRunId,
      }),
    );
    const draft = await configuration.harness.as(EMPLOYEE, () =>
      tryAsk(configuration.harness, {
        queryName: 'payroll.my-payslip',
        payrollResultId: results.items[0]?.payrollResultId,
      }),
    );

    expect(draft.ok).toBe(false);
  });

  it('never shows a colleague’s payslip, and says not found rather than forbidden', async () => {
    const configuration = await configured({ employments: 2 });

    await finalized(configuration);
    configuration.harness.actingAsEmployment(configuration.employmentId);

    const own = (await mine(configuration)).items.map((item) => item.payrollResultId);
    const all = await configuration.harness.as(ADMIN, async () => {
      const runs = await ask<{ items: readonly { payrollRunId: string }[] }>(
        configuration.harness,
        { queryName: 'payroll.runs', payrollPeriodId: configuration.payrollPeriodId },
      );

      return ask<{ items: readonly { payrollResultId: string }[] }>(configuration.harness, {
        queryName: 'payroll.results',
        payrollRunId: runs.items[0]?.payrollRunId,
      });
    });
    const colleague = all.items.find((item) => !own.includes(item.payrollResultId));

    expect(own).toHaveLength(1);
    expect(colleague).toBeDefined();

    const refused = await configuration.harness.as(EMPLOYEE, () =>
      tryAsk(configuration.harness, {
        queryName: 'payroll.my-payslip',
        payrollResultId: colleague?.payrollResultId,
      }),
    );

    expect(refused.ok).toBe(false);
    expect(JSON.stringify(refused)).toContain('not_found');
  });

  it('is nobody’s list when the caller has no employment', async () => {
    const configuration = await configured();

    await finalized(configuration);
    configuration.harness.actingAsEmployment(undefined);

    expect((await mine(configuration)).items).toEqual([]);
  });

  it('needs payroll.read-own and nothing wider', async () => {
    const ownOnly = harnessFor({ permissions: [PayrollPermissions.readOwn] });
    const resultReader = harnessFor({ permissions: [PayrollPermissions.readResult] });

    ownOnly.actingAsEmployment(uuidV7());
    resultReader.actingAsEmployment(uuidV7());

    const answered = await ownOnly.as(EMPLOYEE, () =>
      tryAsk(ownOnly, { queryName: 'payroll.my-payslips' }),
    );
    const refused = await resultReader.as(EMPLOYEE, () =>
      tryAsk(resultReader, { queryName: 'payroll.my-payslips' }),
    );

    expect(answered.ok).toBe(true);
    expect(refused.ok).toBe(false);
  });
});
