import { describe, expect, it, vi } from 'vitest';

import { translator } from '../shell/locale';

/** The payroll journal download (8 Dec 2026): lines as booked, and totals per account. */

const answers = new Map<string, unknown>();

vi.mock('../shell/api-request', () => ({
  apiOutcome: (path: string) => {
    const bare = path.replace(/[?&]page=\d+&size=\d+$/u, '');
    return Promise.resolve(
      answers.has(bare) ? { kind: 'ok', value: answers.get(bare) } : { kind: 'missing' },
    );
  },
}));

const { payrollJournal } = await import('./journal-report');

const RUN = '6f1e2d3c-4b5a-4987-8a6b-5c4d3e2f1a0b';
const money = (minor: string) => ({
  amountMinor: minor,
  amount: (Number(minor) / 1000).toFixed(3),
  currencyCode: 'JOD',
  currencyExponent: 3,
});
const line = (direction: string, account: string, purpose: string, minor: string) => ({
  accountingLineId: `${account}-${purpose}`,
  employmentId: 'e-1',
  direction,
  accountReference: account,
  amount: money(minor),
  journalReference: `${RUN}:2026-11`,
  purpose,
});

describe('payroll journal report', () => {
  it('writes each line and the per-account totals, debits equal to credits', async () => {
    answers.set(`/payroll/runs/${RUN}`, {
      payrollRunId: RUN,
      payrollPeriodId: 'p-1',
      runSequence: 1,
      status: 'finalized',
    });
    answers.set('/employments', { items: [] });
    answers.set(`/payroll/runs/${RUN}/accounting-output`, {
      items: [
        line('debit', '6110', 'gross_pay', '1000000'),
        line('debit', '6120', 'employer_social_security', '142500'),
        line('credit', '2310', 'social_security_payable', '217500'),
        line('credit', '2320', 'income_tax_payable', '20000'),
        line('credit', '2300', 'net_pay', '905000'),
      ],
      total: 5,
    });
    const t = translator('en');
    const sheets = await payrollJournal({
      language: 'en',
      t,
      from: '2026-11-01',
      to: '2026-11-30',
      runId: RUN,
      today: '2026-12-08',
    });
    expect(sheets).toHaveLength(2);
    expect(sheets[0]?.rows).toHaveLength(5);
    const totals = sheets[1]?.rows ?? [];
    expect(totals.at(-1)).toEqual(['Total', '', '1142.500', '1142.500']);
    expect(totals[0]).toEqual(['6110', 'Salaries and wages (gross)', '1000.000', undefined]);
  });
});
