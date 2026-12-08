import { describe, expect, it } from 'vitest';

import type { PaidResult } from '../reports/pay-history';
import { certificateOf, certificateYears } from './tax-certificate';

const money = (amountMinor: string) => ({
  amountMinor,
  amount: '',
  currencyCode: 'JOD',
  currencyExponent: 3,
});
const line = (deductionCode: string, amountMinor: string, liabilityKind?: string) =>
  ({
    deductionCode,
    amount: money(amountMinor),
    detail: liabilityKind === undefined ? {} : { statutory: { liabilityKind } },
  }) as unknown as PaidResult['deductions'][number];

const paid = (employmentId: string, periodEnd: string, gross: string, tax: string): PaidResult =>
  ({
    result: { employmentId, currencyCode: 'JOD', currencyExponent: 3, gross: money(gross) },
    period: { periodEnd },
    deductions: [
      line('jo-ssc-employee', '50000', 'social_security'),
      line('jo-income-tax', tax, 'income_tax'),
    ],
  }) as unknown as PaidResult;

describe('the yearly salaries and tax certificate', () => {
  it("adds up one person's finalized months, by month and in total, and nobody else's", () => {
    const certificate = certificateOf(
      [
        paid('e-1', '2026-01-31', '1000000', '20000'),
        paid('e-1', '2026-02-28', '1000000', '20000'),
        // A correction run in February counts in the same month.
        paid('e-1', '2026-02-28', '100000', '5000'),
        paid('e-2', '2026-01-31', '9000000', '900000'),
      ],
      'e-1',
    );

    expect(certificate.totals).toHaveLength(1);
    expect([
      certificate.totals[0]?.gross,
      certificate.totals[0]?.incomeTax,
      certificate.totals[0]?.socialSecurity,
    ]).toEqual([2_100_000n, 45_000n, 150_000n]);
    expect(certificate.months.map((m) => [m.month, m.gross])).toEqual([
      ['2026-01', 1_000_000n],
      ['2026-02', 1_100_000n],
    ]);
  });

  it('offers this year and the five before it', () => {
    expect(certificateYears('2026-12-08')).toEqual([2026, 2025, 2024, 2023, 2022, 2021]);
  });
});
