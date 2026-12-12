import { describe, expect, it } from 'vitest';

import type { DeductionLine, PayrollResultState } from './payroll-lines.js';
import { accountingBalances, accountingFor, wholeTo } from './payroll-outputs.js';
import {
  amendPayrollGroup,
  isAccountCode,
  journalAccountsOf,
  type PayrollGroupState,
} from './payroll-group.js';

/** The journal an accountant posts (8 Dec 2026): employer Social Security and split liabilities. */

const jod = (dinars: number) => ({
  amountMinor: BigInt(Math.round(dinars * 1_000)),
  currencyCode: 'JOD',
  currencyExponent: 3,
});

const deduction = (
  code: string,
  dinars: number,
  statutory?: DeductionLine['detail']['statutory'],
): DeductionLine => ({
  deductionLineId: `d-${code}`,
  employmentId: 'e-1',
  sequence: 0,
  deductionSource: statutory === undefined ? 'voluntary' : 'statutory',
  deductionCode: code,
  payrollTreatmentCode: statutory === undefined ? 'voluntary' : 'statutory',
  amount: jod(dinars),
  calculationReason: code,
  detail: statutory === undefined ? {} : { statutory },
  priority: 10,
});

const statutory = (extra: Record<string, unknown>) =>
  ({
    packId: 'jo',
    packVersion: 'test',
    ruleIds: [],
    explanationEn: '',
    explanationAr: '',
    warnings: [],
    ...extra,
  }) as NonNullable<DeductionLine['detail']['statutory']>;

/** JOD 1,000 gross: SSC 75 (employer 142.5), income tax 20, union dues 5, net 900. */
const result: PayrollResultState = {
  payrollResultId: 'r-1',
  payrollRunId: 'run-1',
  employmentId: 'e-1',
  currencyCode: 'JOD',
  currencyExponent: 3,
  gross: jod(1_000),
  totalDeductions: jod(100),
  net: jod(900),
  earnings: [],
  deductions: [
    deduction(
      'jo-ssc-employee',
      75,
      statutory({
        employerRateBasisPoints: 1_425,
        employerContributionMinor: '142500',
        liabilityKind: 'social_security',
      }),
    ),
    deduction('jo-income-tax', 20, statutory({ liabilityKind: 'income_tax' })),
    deduction('union-dues', 5),
  ],
  snapshotDigest: 'digest',
  calculationVersion: 1,
};

const journal = (accounts: Partial<Parameters<typeof accountingFor>[0]> = {}) => {
  const lines = accountingFor({
    result,
    allocations: wholeTo('centre-1'),
    expenseAccount: '6110',
    deductionAccount: '2390',
    payableAccount: '2300',
    journalReference: 'j-1',
    identifier: (sequence) => `line-${sequence}`,
    ...accounts,
  });
  if (!lines.ok) throw new Error('refused');
  return lines.value;
};

const amounts = (lines: ReturnType<typeof journal>) =>
  lines.map((line) => [
    line.direction,
    line.accountReference,
    line.purpose,
    line.amount.amountMinor,
  ]);

describe('payroll journal', () => {
  it('books the employer share and keeps tax and Social Security apart', () => {
    const lines = journal({
      employerCostAccount: '6120',
      socialSecurityPayableAccount: '2310',
      taxPayableAccount: '2320',
    });
    expect(amounts(lines)).toEqual([
      ['debit', '6110', 'gross_pay', 1_000_000n],
      ['debit', '6120', 'employer_social_security', 142_500n],
      ['credit', '2310', 'social_security_payable', 217_500n],
      ['credit', '2320', 'income_tax_payable', 20_000n],
      ['credit', '2390', 'other_deductions', 5_000n],
      ['credit', '2300', 'net_pay', 900_000n],
    ]);
    expect(accountingBalances(lines)).toBe(true);
  });

  it('falls back to the expense and deduction accounts and still balances', () => {
    const lines = journal();
    expect(lines.filter((l) => l.accountReference === '2390').map((l) => l.purpose)).toEqual([
      'social_security_payable',
      'income_tax_payable',
      'other_deductions',
    ]);
    expect(accountingBalances(lines)).toBe(true);
  });

  it('reads a line written before the liability kind existed by its shape', () => {
    const old: PayrollResultState = {
      ...result,
      deductions: result.deductions.map((line) => {
        const detail = line.detail.statutory;
        if (detail === undefined) return line;
        const { liabilityKind: _dropped, ...rest } = detail;
        return { ...line, detail: { statutory: rest } };
      }),
    };
    const lines = accountingFor({
      result: old,
      allocations: wholeTo('centre-1'),
      expenseAccount: '6110',
      deductionAccount: '2390',
      payableAccount: '2300',
      socialSecurityPayableAccount: '2310',
      taxPayableAccount: '2320',
      journalReference: 'j-1',
      identifier: (sequence) => `line-${sequence}`,
    });
    if (!lines.ok) throw new Error('refused');
    const credits = lines.value.filter((l) => l.direction === 'credit');
    expect(credits.map((l) => [l.accountReference, l.amount.amountMinor])).toEqual([
      ['2310', 217_500n],
      ['2320', 20_000n],
      ['2390', 5_000n],
      ['2300', 900_000n],
    ]);
  });

  it('splits the employer share across cost centres without losing a fils', () => {
    const lines = journal({
      allocations: [
        { costCenterId: 'a', basisPoints: 3_333 },
        { costCenterId: 'b', basisPoints: 6_667 },
      ],
    });
    const employer = lines.filter((l) => l.purpose === 'employer_social_security');
    expect(employer.reduce((sum, l) => sum + l.amount.amountMinor, 0n)).toBe(142_500n);
    expect(accountingBalances(lines)).toBe(true);
  });
});

describe('pay group account codes', () => {
  const group = {
    payrollGroupId: 'g-1',
    expenseAccount: 'payroll-expense',
    deductionAccount: 'payroll-deductions',
    payableAccount: 'payroll-payable',
    paymentMethodCode: 'bank-transfer',
    version: 3,
  } as PayrollGroupState;

  it('lets the accountant set and later clear the optional accounts', () => {
    const set = amendPayrollGroup(group, {
      expenseAccount: '6110',
      taxPayableAccount: '2320',
      expectedVersion: 3,
    });
    if (!set.ok) throw new Error('refused');
    expect(journalAccountsOf(set.value)).toMatchObject({ expense: '6110', taxPayable: '2320' });

    const cleared = amendPayrollGroup(set.value, { taxPayableAccount: '', expectedVersion: 4 });
    if (!cleared.ok) throw new Error('refused');
    expect(journalAccountsOf(cleared.value).taxPayable).toBe('payroll-deductions');
  });

  it('refuses a code with a line break, which would break a journal file', () => {
    const refused = amendPayrollGroup(group, { expenseAccount: '61\n10', expectedVersion: 3 });
    expect(refused.ok).toBe(false);
  });

  it('refuses a stale version', () => {
    expect(amendPayrollGroup(group, { expenseAccount: '6110', expectedVersion: 2 }).ok).toBe(false);
  });
});

describe('account codes (security review L-1)', () => {
  it('takes ordinary codes, Arabic included', () => {
    expect(isAccountCode('6110')).toBe(true);
    expect(isAccountCode('2310-SSC')).toBe(true);
    expect(isAccountCode('رواتب 6110')).toBe(true);
  });

  it('refuses control, bidi and zero-width characters', () => {
    for (const bad of ['61\u0085', '61\u009f', '‮6110', '61⁦', '61​', '﻿61']) {
      expect(isAccountCode(bad)).toBe(false);
    }
  });

  it('refuses a code that would start a spreadsheet formula', () => {
    for (const bad of ['=SUM(A1)', '+61', '-61', '@61']) expect(isAccountCode(bad)).toBe(false);
  });

  it('refuses empty and over-long codes', () => {
    expect(isAccountCode('')).toBe(false);
    expect(isAccountCode('9'.repeat(65))).toBe(false);
    expect(isAccountCode('9'.repeat(64))).toBe(true);
  });
});

describe('overtime base (8 Dec 2026)', () => {
  const group = { payrollGroupId: 'g-1', version: 1 } as PayrollGroupState;

  it('takes fixed pay or basic, and refuses anything else', () => {
    const basic = amendPayrollGroup(group, { overtimeBase: 'basic', expectedVersion: 1 });
    expect(basic.ok && basic.value.overtimeBase).toBe('basic');
    expect(amendPayrollGroup(group, { overtimeBase: 'gross', expectedVersion: 1 }).ok).toBe(false);
  });
});

describe('payroll journal with a provident fund (ADR-0100)', () => {
  it('books the company share as a cost and both shares to the provident fund payable', () => {
    const provident: DeductionLine = {
      ...deduction('provident-fund', 20),
      deductionSource: 'benefit',
      detail: {
        provident: {
          fundVersion: 1,
          base: 'basic',
          baseAmountMinor: '1000000',
          employeeBasisPoints: 200,
          employerBasisPoints: 300,
          employerContributionMinor: '30000',
        },
      },
    };
    const lines = accountingFor({
      result: {
        ...result,
        totalDeductions: jod(120),
        net: jod(880),
        deductions: [...result.deductions, provident],
      },
      allocations: wholeTo('centre-1'),
      expenseAccount: '6110',
      deductionAccount: '2390',
      payableAccount: '2300',
      journalReference: 'j-1',
      identifier: (sequence) => `line-${sequence}`,
    });
    if (!lines.ok) throw new Error('refused');

    expect(accountingBalances(lines.value)).toBe(true);
    const of = (purpose: string) =>
      lines.value.filter((line) => line.purpose === purpose).map((line) => line.amount.amountMinor);
    expect(of('employer_provident_fund')).toEqual([30_000n]);
    expect(of('provident_fund_payable')).toEqual([50_000n]);
    expect(of('other_deductions')).toEqual([5_000n]);
  });
});
