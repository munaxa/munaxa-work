import { describe, expect, it, vi } from 'vitest';

import { translator } from '../shell/locale';

import type { Sheet } from './xlsx';

/** The bank transfer list (ADR-0096): accounts to pay, and accounts to check first. */

const answers = new Map<string, unknown>();

vi.mock('../shell/api-request', () => ({
  apiOutcome: (path: string) => {
    const bare = path.replace(/[?&]page=\d+&size=\d+$/u, '');
    return Promise.resolve(
      answers.has(bare) ? { kind: 'ok', value: answers.get(bare) } : { kind: 'missing' },
    );
  },
}));

const { bankTransfer, JORDAN_SALARY_PURPOSE } = await import('./bank-transfer-report');

const RUN = '6f1e2d3c-4b5a-4987-8a6b-5c4d3e2f1a0b';
const IBAN = 'JO94CBJO0010000000000131000302';

const payment = (employmentId: string, extra: Record<string, unknown>) => ({
  paymentInstructionId: `pi-${employmentId}`,
  employmentId,
  amount: { amountMinor: '905000', amount: '905.000', currencyCode: 'JOD', currencyExponent: 3 },
  paymentDate: '2026-11-30',
  paymentMethodCode: 'bank_transfer',
  paymentReference: `2026-11:r-${employmentId}`,
  status: 'prepared',
  ...extra,
});

/** The To check sheet says who recorded each account and when (review of work#133, L-2). */
const expectRecorders = (transfers: Sheet | undefined, toCheck: Sheet | undefined): void => {
  expect(transfers?.columns.length).toBe(11);
  expect(toCheck?.columns.length).toBe(13);
  const recorded = (toCheck?.rows ?? []).map((row) => row.slice(11));
  expect(recorded).toEqual([
    ['user:not-a-known-user', '2026-11-20'],
    ['', ''],
  ]);
};

describe('bank transfer list', () => {
  it('lists accounts to pay with the CBJ salary purpose, and flags changed or missing ones', async () => {
    answers.set(`/payroll/runs/${RUN}`, {
      payrollRunId: RUN,
      payrollPeriodId: 'p-1',
      runSequence: 1,
      status: 'finalized',
    });
    answers.set('/payroll/periods', { items: [{ payrollPeriodId: 'p-1', code: '2026-11' }] });
    answers.set('/employments', { items: [] });
    answers.set(`/payroll/runs/${RUN}/payment-instructions`, {
      items: [
        payment('e-1', {
          payeeAccountRef: IBAN,
          payeeAccountHolder: 'Layla Haddad',
          payeeAccountSincePrevious: 'same',
        }),
        payment('e-2', {
          payeeAccountRef: 'GB82WEST12345698765432',
          payeeAccountHolder: 'Omar Saleh',
          payeeAccountSincePrevious: 'changed',
          payeeAccountRecordedBy: 'user:not-a-known-user',
          payeeAccountRecordedAt: '2026-11-20T09:15:00.000Z',
        }),
        payment('e-3', { payeeAccountSincePrevious: 'first' }),
      ],
      total: 3,
    });
    const sheets = await bankTransfer({
      language: 'en',
      t: translator('en'),
      from: '2026-11-01',
      to: '2026-11-30',
      runId: RUN,
      today: '2026-12-08',
    });

    const [transfers, toCheck] = sheets;
    expect(transfers?.rows.map((row) => row[3])).toEqual([IBAN, 'GB82WEST12345698765432']);
    expect(transfers?.rows[0]?.slice(4, 9)).toEqual([
      'JOD',
      '905.000',
      '2026-11-30',
      JORDAN_SALARY_PURPOSE,
      'Salary 2026-11',
    ]);
    expect(toCheck?.rows.map((row) => row[0])).toEqual(['e-2', 'e-3']);
    expect(String(toCheck?.rows[0]?.[10])).toContain('changed');
    expect(String(toCheck?.rows[1]?.[10])).toContain('No bank account');
    expectRecorders(transfers, toCheck);
  });
});
