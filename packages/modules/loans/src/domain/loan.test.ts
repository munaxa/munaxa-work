import { describe, expect, it } from 'vitest';

import {
  checkedTerms,
  currencyExponentOf,
  instalmentOf,
  minorOf,
  nextMonth,
  positionOf,
  type LoanRecord,
} from './loan.js';

const JOD = { currencyCode: 'JOD', currencyExponent: 3 };

const loan = (
  amountMinor: bigint,
  count: number,
): Pick<LoanRecord, 'amount' | 'instalmentMinor' | 'firstPeriod' | 'state'> => ({
  amount: { ...JOD, amountMinor },
  instalmentMinor: instalmentOf(amountMinor, count),
  firstPeriod: '2027-01',
  state: 'active',
});

describe('loan terms', () => {
  it('reads currency minor units from ISO 4217 data', () => {
    expect(currencyExponentOf('JOD')).toBe(3);
    expect(currencyExponentOf('USD')).toBe(2);
    expect(currencyExponentOf('JPY')).toBe(0);
    expect(currencyExponentOf('jod')).toBeUndefined();
  });

  it('reads an amount exactly, refusing more decimals than the currency has', () => {
    expect(minorOf('1500', 3)).toBe(1_500_000n);
    expect(minorOf('1500.25', 3)).toBe(1_500_250n);
    expect(minorOf('1.0001', 3)).toBeUndefined();
    expect(minorOf('-5', 3)).toBeUndefined();
    expect(minorOf('1e3', 3)).toBeUndefined();
  });

  it('rounds the instalment up, so the last one is the remainder', () => {
    expect(instalmentOf(1_000_000n, 3)).toBe(333_334n);
    expect(instalmentOf(900_000n, 3)).toBe(300_000n);
  });

  it('refuses what it cannot record, with a key for each', () => {
    const base = {
      kind: 'loan',
      currencyCode: 'JOD',
      amount: '1000',
      instalmentCount: 10,
      firstPeriod: '2027-01',
    };
    expect(checkedTerms(base).ok).toBe(true);
    const reasons = [
      { ...base, kind: 'gift' },
      { ...base, currencyCode: 'XYZ1' },
      { ...base, amount: '0' },
      { ...base, instalmentCount: 0 },
      { ...base, instalmentCount: 121 },
      { ...base, firstPeriod: '2027-13' },
      { ...base, note: 'x'.repeat(301) },
    ].map((input) => {
      const checked = checkedTerms(input);
      return checked.ok ? 'ok' : checked.reason;
    });
    expect(reasons).toEqual([
      'loan_kind_unknown',
      'loan_currency_unknown',
      'loan_amount_invalid',
      'loan_instalments_invalid',
      'loan_instalments_invalid',
      'loan_first_period_invalid',
      'loan_note_too_long',
    ]);
  });
});

describe('where a loan stands', () => {
  it('schedules the whole amount from the first month when nothing is repaid', () => {
    const position = positionOf(loan(1_000_000n, 3), []);
    expect(position.remainingMinor).toBe(1_000_000n);
    expect(position.upcoming).toEqual([
      { period: '2027-01', amountMinor: 333_334n },
      { period: '2027-02', amountMinor: 333_334n },
      { period: '2027-03', amountMinor: 333_332n },
    ]);
  });

  it('moves the rest on after a short month', () => {
    const position = positionOf(loan(1_000_000n, 3), [
      { periodStart: '2027-01-01', periodEnd: '2027-01-31', amountMinor: 333_334n },
      { periodStart: '2027-02-01', periodEnd: '2027-02-28', amountMinor: 100_000n },
    ]);
    expect(position.repaidMinor).toBe(433_334n);
    expect(position.upcoming).toEqual([
      { period: '2027-03', amountMinor: 333_334n },
      { period: '2027-04', amountMinor: 233_332n },
    ]);
  });

  it('has nothing to come once repaid or cancelled', () => {
    expect(
      positionOf(loan(300_000n, 1), [
        { periodStart: '2027-01-01', periodEnd: '2027-01-31', amountMinor: 300_000n },
      ]).upcoming,
    ).toEqual([]);
    expect(positionOf({ ...loan(300_000n, 1), state: 'cancelled' }, []).upcoming).toEqual([]);
  });

  it('counts months across a year end', () => {
    expect(nextMonth('2026-12')).toBe('2027-01');
    expect(nextMonth('2027-09')).toBe('2027-10');
  });
});
