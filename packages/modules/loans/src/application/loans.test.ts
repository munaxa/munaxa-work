import { describe, expect, it } from 'vitest';
import { uuidV7 } from '@work/kernel';

import { ask, attempt, harnessFor, HR, send } from './loans-test-harness.js';
import { LoansPermissions } from './loans-permissions.js';
import type { LoanPageView, LoanTermsView, LoanView } from '../contracts/views.js';

const EMPLOYEE = 'user:loans-employee';

const given = () => {
  const harness = harnessFor();
  const employmentId = uuidV7();
  harness.employments.add(employmentId);
  const record = (overrides: Record<string, unknown> = {}) =>
    harness.as(HR, () =>
      send<{ loanId: string }>(harness, {
        commandName: 'loans.record-loan',
        employmentId,
        kind: 'loan',
        currencyCode: 'JOD',
        amount: '1000',
        instalmentCount: 3,
        firstPeriod: '2027-01',
        ...overrides,
      }),
    );
  return { harness, employmentId, record };
};

describe('HR records a loan; payroll deducts it', () => {
  it('records the terms and shows the schedule', async () => {
    const { harness, record } = given();
    const { loanId } = await record({ note: 'car repair' });
    const view = await harness.as(HR, () =>
      ask<LoanView>(harness, { queryName: 'loans.read-loan', loanId }),
    );
    expect(view.instalment.amountMinor).toBe('333334');
    expect(view.remaining?.amountMinor).toBe('1000000');
    expect(view.upcoming.map((line) => line.period)).toEqual(['2027-01', '2027-02', '2027-03']);
    expect(view.note).toBe('car repair');
  });

  it('refuses an employment it cannot find, and bad terms', async () => {
    const { record } = given();
    await expect(record({ employmentId: uuidV7() })).rejects.toThrow('loan_employment_unknown');
    await expect(record({ amount: '10.0001' })).rejects.toThrow('loan_amount_invalid');
  });

  it('derives the balance from what payroll took, and says so when payroll cannot be asked', async () => {
    const { harness, record } = given();
    const { loanId } = await record();
    harness.repayments.set(loanId, [
      { periodStart: '2027-01-01', periodEnd: '2027-01-31', amountMinor: 333_334n },
    ]);
    const page = await harness.as(HR, () =>
      ask<LoanPageView>(harness, { queryName: 'loans.list-loans' }),
    );
    expect(page.items[0]?.remaining?.amountMinor).toBe('666666');
    expect(page.items[0]?.repayments).toHaveLength(1);

    harness.payroll.unknown = true;
    const unknown = await harness.as(HR, () =>
      ask<LoanView>(harness, { queryName: 'loans.read-loan', loanId }),
    );
    expect(unknown.repaymentsKnown).toBe(false);
    expect(unknown.remaining).toBeUndefined();
  });

  it('cancels only while nothing was repaid, and only at the version seen', async () => {
    const { harness, record } = given();
    const first = await record();
    const second = await record();
    harness.repayments.set(second.loanId, [
      { periodStart: '2027-01-01', periodEnd: '2027-01-31', amountMinor: 1n },
    ]);
    const cancel = (loanId: string, expectedVersion: number) =>
      harness.as(HR, () =>
        attempt(harness, {
          commandName: 'loans.cancel-loan',
          loanId,
          reason: 'recorded twice',
          expectedVersion,
        }),
      );

    expect((await cancel(first.loanId, 2)).ok).toBe(false);
    expect((await cancel(first.loanId, 1)).ok).toBe(true);
    expect(JSON.stringify(await cancel(first.loanId, 2))).toContain('loan_already_cancelled');
    expect(JSON.stringify(await cancel(second.loanId, 1))).toContain('loan_has_repayments');
  });

  it('takes the finalize lock before asking payroll what was repaid (review L-1)', async () => {
    const { harness, record } = given();
    const { loanId } = await record();
    await harness.as(HR, () =>
      send(harness, {
        commandName: 'loans.cancel-loan',
        loanId,
        reason: 'recorded twice',
        expectedVersion: 1,
      }),
    );
    expect(harness.order).toEqual(['lock', 'repayments']);
  });

  it('gives payroll active loans from their first month only', async () => {
    const { harness, employmentId, record } = given();
    await record();
    await record({ firstPeriod: '2027-03', kind: 'advance', instalmentCount: 1 });
    const terms = (periodStart: string) =>
      harness.as(HR, () =>
        ask<{ loans: LoanTermsView[] }>(harness, {
          queryName: 'loans.payroll-terms',
          employmentIds: [employmentId],
          periodStart,
        }),
      );
    expect((await terms('2027-01-01')).loans).toHaveLength(1);
    expect((await terms('2027-03-01')).loans.map((loan) => loan.kind).sort()).toEqual([
      'advance',
      'loan',
    ]);
  });

  it('shows an employee their own loans only', async () => {
    const { harness, employmentId, record } = given();
    await record();
    const mine = harnessFor({ permissions: [LoansPermissions.readOwn] });
    expect(
      (await mine.as(EMPLOYEE, () => attempt(mine, { commandName: 'loans.record-loan' }))).ok,
    ).toBe(false);

    harness.audience.own = employmentId;
    const own = await harness.as(EMPLOYEE, () =>
      ask<{ items: LoanView[] }>(harness, { queryName: 'loans.my-loans' }),
    );
    expect(own.items).toHaveLength(1);
    harness.audience.own = uuidV7();
    const other = await harness.as(EMPLOYEE, () =>
      ask<{ items: LoanView[] }>(harness, { queryName: 'loans.my-loans' }),
    );
    expect(other.items).toHaveLength(0);
  });
});
