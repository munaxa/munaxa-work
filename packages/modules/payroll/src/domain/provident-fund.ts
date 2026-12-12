import { basisPointsOf, type MoneyAmount } from './money-amount.js';
import type { DeductionLine, EarningLine } from './payroll-lines.js';
import type { CompensationCurrencyFacts, ProvidentFacts } from './payroll-snapshot.js';
import { accept, type PayrollResult } from './payroll-rejection.js';
import type { ProvidentFundBase } from './payroll-vocabulary.js';

/**
 * The company provident fund (owner, 12 Dec 2026: "an admin can add it with a percentage from
 * employee and company"; ADR-0100).
 *
 * The company sets the employee's and the company's percentage once, and what the percentage is
 * taken from: the basic salary only (what Jordanian accountants usually do) or all fixed monthly
 * pay. HR then adds each employee who is in the fund, from a date. The employee's share is a
 * deduction on the payslip; the company's share is a cost the company pays on top, recorded beside
 * the line and never taken from the salary. Neither lowers the income tax: the pack is given only
 * unpaid leave as a reduction of taxable pay, so the tax is exactly what it was.
 *
 * The base is this month's earning lines of those components, so a part month (a joiner, a leaver,
 * unpaid days already prorated by Compensation) pays a part contribution.
 */

/** At most 100% each, in basis points (1% = 100). */
export const MAX_PROVIDENT_BASIS_POINTS = 10_000;

export const PROVIDENT_FUND_CODE = 'provident-fund';
export const PROVIDENT_FUND_TREATMENT = 'provident-fund';
/** After statutory and configured deductions, before loans (900). */
export const PROVIDENT_FUND_PRIORITY = 800;

/** The recurring components the fund's percentage is taken from. */
const baseComponentIds = (
  block: CompensationCurrencyFacts,
  base: ProvidentFundBase,
): ReadonlySet<string> =>
  new Set(
    block.recurring
      .filter((component) => base === 'fixed_pay' || component.kind === 'base')
      .map((component) => component.componentId),
  );

/**
 * The employee's provident fund line for one currency block, or none: not a member, no base pay
 * this month, or a 0% employee and company share.
 */
export const providentLine = (
  context: {
    readonly employmentId: string;
    readonly identifier: (sequence: number) => string;
  },
  inputs: {
    readonly block: CompensationCurrencyFacts;
    readonly earnings: readonly EarningLine[];
    readonly gross: MoneyAmount;
    readonly provident: ProvidentFacts | undefined;
  },
  sequence: number,
): PayrollResult<DeductionLine | undefined> => {
  const facts = inputs.provident;
  if (facts === undefined) return accept(undefined);

  const ids = baseComponentIds(inputs.block, facts.base);
  const baseMinor = inputs.earnings
    .filter(
      (line) =>
        line.earningSource === 'compensation_recurring' &&
        line.componentId !== undefined &&
        ids.has(line.componentId),
    )
    .reduce((total, line) => total + line.amount.amountMinor, 0n);
  if (baseMinor <= 0n) return accept(undefined);

  const base: MoneyAmount = { ...inputs.gross, amountMinor: baseMinor };
  const employee = basisPointsOf(base, facts.employeeBasisPoints, 'half-up');
  if (!employee.ok) return employee;
  const employer = basisPointsOf(base, facts.employerBasisPoints, 'half-up');
  if (!employer.ok) return employer;
  if (employee.value.amountMinor === 0n && employer.value.amountMinor === 0n) {
    return accept(undefined);
  }

  return accept({
    deductionLineId: context.identifier(sequence),
    employmentId: context.employmentId,
    sequence,
    deductionSource: 'benefit',
    deductionCode: PROVIDENT_FUND_CODE,
    payrollTreatmentCode: PROVIDENT_FUND_TREATMENT,
    amount: employee.value,
    calculationReason: 'provident_fund_share',
    detail: {
      basisAmountMinor: baseMinor.toString(),
      basisPoints: facts.employeeBasisPoints,
      roundingMode: 'half-up',
      provident: {
        fundVersion: facts.fundVersion,
        base: facts.base,
        baseAmountMinor: baseMinor.toString(),
        employeeBasisPoints: facts.employeeBasisPoints,
        employerBasisPoints: facts.employerBasisPoints,
        employerContributionMinor: employer.value.amountMinor.toString(),
      },
    },
    sourceReference: `provident-member:${String(facts.memberVersion)}`,
    priority: PROVIDENT_FUND_PRIORITY,
  });
};
