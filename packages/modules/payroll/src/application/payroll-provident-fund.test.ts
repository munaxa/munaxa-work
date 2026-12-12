import { describe, expect, it } from 'vitest';
import { uuidV7 } from '@work/kernel';

import type { ProvidentFundView } from '../contracts/provident-views.js';
import type { DeductionLineView, PayrollResultView } from '../contracts/views.js';
import { ADMIN, calculated, compensationFacts, configured } from './payroll-scenarios.js';
import { ask, attempt, harnessFor, tryAsk } from './payroll-test-harness.js';
import { PayrollPermissions } from './payroll-permissions.js';

/**
 * The company provident fund (ADR-0100; owner, 12 Dec 2026). The accountant's employee: basic
 * 1,871 and a site allowance of 200; the fund takes 2% of basic from the employee (37.420) and the
 * company pays 2% on top.
 */

type Configuration = Awaited<ReturnType<typeof configured>>;

const BASIC = { amountMinor: 1_871_000n, currencyCode: 'JOD', currencyExponent: 3 };
const SITE = { amountMinor: 200_000n, currencyCode: 'JOD', currencyExponent: 3 };

const withSiteAllowance = (configuration: Configuration): void => {
  configuration.harness.compensation.set(
    configuration.employmentId,
    compensationFacts({
      currencies: [
        {
          currencyCode: 'JOD',
          currencyExponent: 3,
          recurring: [
            {
              componentId: uuidV7(),
              componentCode: 'basic',
              kind: 'base',
              payrollTreatmentCode: 'jo.basic',
              proratable: true,
              amount: BASIC,
              effectiveFrom: '2020-01-01',
              partialPeriod: false,
            },
            {
              componentId: uuidV7(),
              componentCode: 'site',
              kind: 'allowance',
              payrollTreatmentCode: 'jo.site_allowance',
              proratable: true,
              amount: SITE,
              effectiveFrom: '2020-01-01',
              partialPeriod: false,
            },
          ],
          oneTime: [],
        },
      ],
    }),
  );
};

const setFund = (
  configuration: Configuration,
  base: 'basic' | 'fixed_pay',
  expectedVersion?: number,
) =>
  configuration.harness.as(ADMIN, () =>
    attempt(configuration.harness, {
      commandName: 'payroll.record-provident-fund',
      employeeBasisPoints: 200,
      employerBasisPoints: 200,
      base,
      effectiveFrom: '2026-01-01',
      ...(expectedVersion === undefined ? {} : { expectedVersion }),
    }),
  );

const join = (configuration: Configuration, joinedOn: string, leftOn?: string, expected?: number) =>
  configuration.harness.as(ADMIN, () =>
    attempt(configuration.harness, {
      commandName: 'payroll.record-provident-member',
      employmentId: configuration.employmentId,
      joinedOn,
      ...(leftOn === undefined ? {} : { leftOn }),
      ...(expected === undefined ? {} : { expectedVersion: expected }),
    }),
  );

const providentLinesOf = async (
  configuration: Configuration,
): Promise<readonly DeductionLineView[]> => {
  const { harness } = configuration;
  const { payrollRunId } = await calculated(configuration);
  const results = await harness.as(ADMIN, () =>
    ask<{ items: readonly PayrollResultView[] }>(harness, {
      queryName: 'payroll.results',
      payrollRunId,
    }),
  );
  const lines = await harness.as(ADMIN, () =>
    ask<{ items: readonly DeductionLineView[] }>(harness, {
      queryName: 'payroll.deductions',
      payrollResultId: results.items[0]?.payrollResultId ?? '',
    }),
  );
  return lines.items.filter((line) => line.deductionCode === 'provident-fund');
};

describe('the company provident fund', () => {
  it('takes 2% of basic from a member and records the company’s 2% beside it', async () => {
    const configuration = await configured();
    withSiteAllowance(configuration);
    expect((await setFund(configuration, 'basic')).ok).toBe(true);
    expect((await join(configuration, '2026-01-01')).ok).toBe(true);

    const [line] = await providentLinesOf(configuration);

    expect(line?.amount.amountMinor).toBe('37420');
    expect(line?.deductionSource).toBe('benefit');
    expect(line?.detail.provident).toMatchObject({
      base: 'basic',
      baseAmountMinor: '1871000',
      employeeBasisPoints: 200,
      employerBasisPoints: 200,
      employerContributionMinor: '37420',
    });
  });

  it('takes the percentage of all fixed pay when the fund says so', async () => {
    const configuration = await configured();
    withSiteAllowance(configuration);
    await setFund(configuration, 'fixed_pay');
    await join(configuration, '2026-01-01');

    const [line] = await providentLinesOf(configuration);

    expect(line?.amount.amountMinor).toBe('41420');
  });

  it('takes nothing from somebody who is not in the fund, or who left it before the month', async () => {
    const outside = await configured();
    withSiteAllowance(outside);
    await setFund(outside, 'basic');
    expect(await providentLinesOf(outside)).toHaveLength(0);

    const left = await configured();
    withSiteAllowance(left);
    await setFund(left, 'basic');
    await join(left, '2026-01-01');
    await join(left, '2026-01-01', '2026-05-31', 1);
    expect(await providentLinesOf(left)).toHaveLength(0);
  });

  it('takes nothing until the fund is set up, even for a member', async () => {
    const configuration = await configured();
    withSiteAllowance(configuration);
    await join(configuration, '2026-01-01');

    expect(await providentLinesOf(configuration)).toHaveLength(0);
  });

  it('keeps every version and refuses a save from a version somebody else replaced', async () => {
    const configuration = await configured();
    await setFund(configuration, 'basic');
    const stale = await setFund(configuration, 'fixed_pay');
    expect(stale.ok).toBe(false);
    expect((await setFund(configuration, 'fixed_pay', 1)).ok).toBe(true);
    await join(configuration, '2026-01-01');

    const view = await configuration.harness.as(ADMIN, () =>
      ask<ProvidentFundView>(configuration.harness, { queryName: 'payroll.provident-fund' }),
    );

    expect(view.terms.map((terms) => [terms.fundVersion, terms.base])).toEqual([
      [2, 'fixed_pay'],
      [1, 'basic'],
    ]);
    expect(view.members.map((member) => member.employmentId)).toEqual([configuration.employmentId]);
  });

  it('refuses a percentage above 100% and a leaving date before joining', async () => {
    const configuration = await configured();
    const tooHigh = await configuration.harness.as(ADMIN, () =>
      attempt(configuration.harness, {
        commandName: 'payroll.record-provident-fund',
        employeeBasisPoints: 10_001,
        employerBasisPoints: 0,
        base: 'basic',
        effectiveFrom: '2026-01-01',
      }),
    );
    expect(tooHigh.ok).toBe(false);
    expect((await join(configuration, '2026-05-01', '2026-04-30')).ok).toBe(false);
  });

  it('is payroll.manage only', async () => {
    const harness = harnessFor({
      permissions: [PayrollPermissions.read, PayrollPermissions.payment],
    });
    const refused = await harness.as(ADMIN, () =>
      attempt(harness, {
        commandName: 'payroll.record-provident-member',
        employmentId: uuidV7(),
        joinedOn: '2026-01-01',
      }),
    );
    expect(refused.ok).toBe(false);
    const unread = await harness.as(ADMIN, () =>
      tryAsk(harness, { queryName: 'payroll.provident-fund' }),
    );
    expect(unread.ok).toBe(false);
  });
});
