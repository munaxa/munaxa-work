import { allocated, type MoneyAmount } from './money-amount.js';
import type { PayrollResultState } from './payroll-lines.js';
import { accept, refuse, type PayrollResult } from './payroll-rejection.js';
import type { AccountingDirection } from './payroll-vocabulary.js';

/**
 * The two outputs a finalized run produces, and **neither of them does anything**.
 *
 * There is no Finance module, no ledger, no chart of accounts, no bank domain and no payment
 * integration in this repository. So Payroll persists balanced accounting lines and payment
 * instructions in its own tables and publishes them as bounded reads, and stops there: nothing is
 * posted, nothing is transmitted, and no state claims otherwise. `accountingPreparedAt` exists;
 * `posted` does not. `prepared` exists; `executed` does not (ADR-0067).
 *
 * The lines **balance**, and an invariant asserts it. An unbalanced accounting export is worse than
 * none, because it will be discovered by an accountant months later rather than by a test now.
 */

/** What an accounting line is for. Recorded so a journal can label lines that share an account. */
export const ACCOUNTING_PURPOSES = [
  'gross_pay',
  'employer_social_security',
  'employer_provident_fund',
  'social_security_payable',
  'provident_fund_payable',
  'income_tax_payable',
  'other_deductions',
  'net_pay',
] as const;
export type AccountingPurpose = (typeof ACCOUNTING_PURPOSES)[number];

export interface AccountingLine {
  readonly accountingLineId: string;
  readonly payrollRunId: string;
  readonly employmentId: string;
  readonly direction: AccountingDirection;
  /** An opaque tenant-configured code. Payroll owns no chart of accounts. */
  readonly accountReference: string;
  readonly costCenterId?: string;
  readonly unitId?: string;
  readonly amount: MoneyAmount;
  readonly sourceReference: string;
  /** Generated here so a downstream consumer can be idempotent without asking Payroll twice. */
  readonly journalReference: string;
  /** Absent on lines written before purposes were recorded (8 Dec 2026). */
  readonly purpose?: AccountingPurpose;
}

export interface PaymentInstruction {
  readonly paymentInstructionId: string;
  readonly payrollRunId: string;
  /** One instruction per result, enforced by a unique index — a retried finalize writes once. */
  readonly payrollResultId: string;
  readonly employmentId: string;
  readonly amount: MoneyAmount;
  readonly paymentDate: string;
  readonly paymentMethodCode: string;
  readonly paymentReference: string;
  /**
   * The employee's IBAN as payroll held it when the run was finalized (ADR-0096, 8 Dec 2026),
   * absent when none was recorded. Kept on the instruction so the bank transfer list of a run is
   * the same whenever it is downloaded. Nothing executes a transfer.
   */
  readonly payeeAccountRef?: string;
  /** The account holder's name the bank expects beside that IBAN. */
  readonly payeeAccountHolder?: string;
  /**
   * Who recorded that account and when (security review of work#133, L-2), copied with it at
   * finalize: whoever releases the payment cannot read the account history (`payroll.manage`), so
   * a changed account on the list names whose change it was.
   */
  readonly payeeAccountRecordedBy?: string;
  readonly payeeAccountRecordedAt?: Date;
  /**
   * Read only: how `payeeAccountRef` compares with the same employee's last paid run, so whoever
   * releases the payment sees a changed account before the money goes (`first` when none before).
   */
  readonly payeeAccountSincePrevious?: 'first' | 'same' | 'changed';
  readonly status: 'prepared' | 'reversed';
}

/** How a cost is split. Basis points, summing to 10,000, so a split allocates exactly. */
export interface CostAllocation {
  readonly costCenterId: string;
  readonly unitId?: string;
  readonly basisPoints: number;
}

export interface AccountingRequest {
  readonly result: PayrollResultState;
  readonly allocations: readonly CostAllocation[];
  readonly expenseAccount: string;
  readonly deductionAccount: string;
  readonly payableAccount: string;
  /** Falls back to `expenseAccount`. */
  readonly employerCostAccount?: string;
  /** Falls back to `deductionAccount`. */
  readonly socialSecurityPayableAccount?: string;
  /** Falls back to `deductionAccount`. */
  readonly taxPayableAccount?: string;
  readonly journalReference: string;
  readonly identifier: (sequence: number) => string;
}

/**
 * One result, as a balanced journal an accountant can post (8 Dec 2026).
 *
 * Debits: gross pay to the expense account, and the employer's own Social Security share to the
 * employer-cost account, each split across the cost allocation, and so the company's provident fund
 * share (ADR-0100), whose two shares are credited together to the provident fund payable. Credits: the employee's Social
 * Security and the employer's share to the Social Security payable; income tax and the national
 * contribution to the tax payable; every other deduction to the deduction account; net pay to the
 * payable account. Debits equal credits by construction (gross = deductions + net, and the employer
 * share appears once on each side), and finalization checks `accountingBalances` on each result's
 * lines before it writes them, refusing `accounting_unbalanced` otherwise.
 *
 * The splits use an **exact weighted allocation** (`allocated`), not per-share rounding. A split
 * that loses a minor unit produces a journal that does not balance.
 */
export const accountingFor = (
  request: AccountingRequest,
): PayrollResult<readonly AccountingLine[]> => {
  if (request.allocations.length === 0) return refuse('cost_allocation_missing');

  const result = request.result;
  const lines: AccountingLine[] = [];
  const add = writerFor(request, lines);

  const weights = request.allocations.map((allocation) => allocation.basisPoints);
  const debitSplit = (
    minor: bigint,
    account: string,
    purpose: AccountingPurpose,
  ): PayrollResult<undefined> => {
    const whole = { ...result.gross, amountMinor: minor };
    const split = allocated(whole, weights);
    if (!split.ok) return split;
    request.allocations.forEach((allocation, index) => {
      const amount = split.value[index] ?? { ...whole, amountMinor: 0n };
      if (amount.amountMinor === 0n && purpose !== 'gross_pay') return;
      add('debit', account, amount, purpose, allocation);
    });
    return accept(undefined);
  };

  const liabilities = liabilitiesOf(result);
  const employerAccount = request.employerCostAccount ?? request.expenseAccount;
  // Gross pay, then the company's own shares on top of the salary: Social Security and, since
  // ADR-0100, the provident fund.
  for (const [minor, account, purpose] of [
    [result.gross.amountMinor, request.expenseAccount, 'gross_pay'],
    [liabilities.employerSocialSecurity, employerAccount, 'employer_social_security'],
    [liabilities.employerProvident, employerAccount, 'employer_provident_fund'],
  ] as const) {
    const booked = debitSplit(minor, account, purpose);
    if (!booked.ok) return booked;
  }

  const credit = (minor: bigint, account: string, purpose: AccountingPurpose): void => {
    if (minor > 0n) add('credit', account, { ...result.gross, amountMinor: minor }, purpose);
  };
  const socialSecurity = liabilities.employeeSocialSecurity + liabilities.employerSocialSecurity;
  const deductions = request.deductionAccount;
  credit(
    socialSecurity,
    request.socialSecurityPayableAccount ?? deductions,
    'social_security_payable',
  );
  credit(liabilities.incomeTax, request.taxPayableAccount ?? deductions, 'income_tax_payable');
  credit(
    liabilities.employeeProvident + liabilities.employerProvident,
    deductions,
    'provident_fund_payable',
  );
  credit(liabilities.other, deductions, 'other_deductions');
  add('credit', request.payableAccount, result.net, 'net_pay');

  return accept(lines);
};

type Add = (
  direction: AccountingDirection,
  accountReference: string,
  amount: MoneyAmount,
  purpose: AccountingPurpose,
  allocation?: CostAllocation,
) => void;

/** Appends one accounting line of this result to `lines`. */
const writerFor =
  (request: AccountingRequest, lines: AccountingLine[]): Add =>
  (direction, accountReference, amount, purpose, allocation) => {
    lines.push({
      accountingLineId: request.identifier(lines.length),
      payrollRunId: request.result.payrollRunId,
      employmentId: request.result.employmentId,
      direction,
      accountReference,
      ...(allocation === undefined ? {} : { costCenterId: allocation.costCenterId }),
      ...(allocation?.unitId === undefined ? {} : { unitId: allocation.unitId }),
      amount,
      sourceReference: request.result.payrollResultId,
      journalReference: request.journalReference,
      purpose,
    });
  };

interface Liabilities {
  readonly employeeSocialSecurity: bigint;
  readonly employerSocialSecurity: bigint;
  readonly incomeTax: bigint;
  readonly employeeProvident: bigint;
  readonly employerProvident: bigint;
  readonly other: bigint;
}

/**
 * The deductions of a result, by who they are owed to.
 *
 * A statutory line names its kind (`statutory.liabilityKind`). Lines written before that field
 * existed are read by shape: a statutory line that carries an employer rate is Social Security, any
 * other statutory line is income tax or the national contribution, both paid to the tax authority.
 */
const liabilitiesOf = (result: PayrollResultState): Liabilities => {
  let employeeSocialSecurity = 0n;
  let employerSocialSecurity = 0n;
  let incomeTax = 0n;
  let employeeProvident = 0n;
  let employerProvident = 0n;
  let other = 0n;

  for (const line of result.deductions) {
    const provident = line.detail.provident;
    if (provident !== undefined) {
      employeeProvident += line.amount.amountMinor;
      employerProvident += BigInt(provident.employerContributionMinor);
      continue;
    }
    const statutory = line.detail.statutory;
    if (line.deductionSource !== 'statutory' || statutory === undefined) {
      other += line.amount.amountMinor;
      continue;
    }
    const kind =
      statutory.liabilityKind ??
      (statutory.employerRateBasisPoints === undefined ? 'income_tax' : 'social_security');
    if (kind === 'social_security') {
      employeeSocialSecurity += line.amount.amountMinor;
      employerSocialSecurity += BigInt(statutory.employerContributionMinor ?? '0');
    } else {
      incomeTax += line.amount.amountMinor;
    }
  }

  return {
    employeeSocialSecurity,
    employerSocialSecurity,
    incomeTax,
    employeeProvident,
    employerProvident,
    other,
  };
};

/**
 * Whether a set of accounting lines balances, per currency.
 *
 * Per currency because nothing is ever combined across currencies (ADR-0067) — a run paying two
 * currencies produces two balanced journals, not one that nets across a rate nobody owns.
 */
export const accountingBalances = (lines: readonly AccountingLine[]): boolean => {
  const byCurrency = new Map<string, bigint>();

  for (const line of lines) {
    const signed = line.direction === 'debit' ? line.amount.amountMinor : -line.amount.amountMinor;

    byCurrency.set(
      line.amount.currencyCode,
      (byCurrency.get(line.amount.currencyCode) ?? 0n) + signed,
    );
  }

  return [...byCurrency.values()].every((balance) => balance === 0n);
};

export interface PaymentRequest {
  readonly result: PayrollResultState;
  readonly paymentDate: string;
  readonly paymentMethodCode: string;
  readonly paymentInstructionId: string;
  readonly paymentReference: string;
}

/** One result, as a payment instruction that nothing executes. */
export const paymentFor = (request: PaymentRequest): PaymentInstruction => ({
  paymentInstructionId: request.paymentInstructionId,
  payrollRunId: request.result.payrollRunId,
  payrollResultId: request.result.payrollResultId,
  employmentId: request.result.employmentId,
  amount: request.result.net,
  paymentDate: request.paymentDate,
  paymentMethodCode: request.paymentMethodCode,
  paymentReference: request.paymentReference,
  status: 'prepared',
});

/**
 * The default allocation when an employment has one cost centre.
 *
 * A single 100% pair. The split machinery exists because the architecture supports splitting and
 * assuming otherwise would be an assumption; the only input Employment publishes fills it with one
 * pair, which is stated rather than hidden.
 */
export const wholeTo = (costCenterId: string, unitId?: string): readonly CostAllocation[] => [
  { costCenterId, ...(unitId === undefined ? {} : { unitId }), basisPoints: 10_000 },
];
