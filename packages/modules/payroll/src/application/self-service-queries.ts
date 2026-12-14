import { success, type Query, type QueryHandler } from '@work/kernel';

import { notFound } from './payroll-context.js';
import { noPayrollAudience } from './payroll-audience-port.js';
import { PayrollPermissions } from './payroll-permissions.js';
import { readPayslipHandler } from './result-queries.js';
import { resultView } from './payroll-views.js';
import type { MoneyAmountView } from '../domain/money-amount.js';
import type { DeductionLineView, EarningLineView, PayslipView } from '../contracts/views.js';
import type { PayrollResultState } from '../domain/payroll-lines.js';
import type { PayrollDependencies } from './payroll-dependencies.js';

/**
 * The employee's own payslips (employee portal).
 *
 * **No query here takes an `employmentId`.** Whose payslips are read is decided by the
 * `PayrollAudiencePort`, which resolves the authenticated membership to its primary employment on
 * the server. That is the whole of the access control these handlers add, behind
 * `payroll.read-own`, which the employee role holds instead of `payroll.read-result`.
 *
 * **Only finalized results.** A calculated but unapproved run is not yet what anybody will be paid.
 *
 * **Somebody else's payslip is not found, not forbidden**, exactly as one in another tenant is, so
 * an identifier confirms nothing. Ownership is checked on the bare result, before the payslip is
 * assembled, so a colleague's identifier costs no more to refuse than a missing one.
 *
 * **The employee's view is narrower than the register's.** Internal identifiers (the employment,
 * components, source references), the calculation digest and version, and the country pack's rule
 * identifiers and raw warning codes are left out; a flagged statutory line says only that it is
 * flagged. What remains is what a payslip says: the period, the figures, and how each was worked out.
 */

/** Three years of monthly pay, plus room for reversals and off-cycle runs. */
export const MAX_OWN_PAYSLIPS = 60;

export interface OwnPayslipSummary {
  readonly payrollResultId: string;
  readonly periodCode: string;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly paymentDate: string;
  readonly currencyCode: string;
  readonly currencyExponent: number;
  readonly gross: MoneyAmountView;
  readonly totalDeductions: MoneyAmountView;
  readonly net: MoneyAmountView;
}

export interface OwnPayslipsView {
  readonly items: readonly OwnPayslipSummary[];
}

/** How a statutory figure was worked out, as an employee reads it. */
export interface OwnStatutoryDetail {
  readonly explanationEn: string;
  readonly explanationAr: string;
  readonly flaggedForReview: boolean;
  readonly contributionWageMinor?: string;
  readonly employeeRateBasisPoints?: number;
  readonly employerRateBasisPoints?: number;
  readonly employerContributionMinor?: string;
}

export interface OwnPayslipLine {
  readonly lineId: string;
  readonly code: string;
  readonly amount: MoneyAmountView;
  readonly statutory?: OwnStatutoryDetail;
}

export interface OwnPayslipView extends OwnPayslipSummary {
  readonly earnings: readonly OwnPayslipLine[];
  readonly deductions: readonly OwnPayslipLine[];
}

export interface ReadMyPayslips extends Query {
  readonly queryName: 'payroll.my-payslips';
}

export interface ReadMyPayslip extends Query {
  readonly queryName: 'payroll.my-payslip';
  readonly payrollResultId: string;
}

const ownEmployment = (dependencies: PayrollDependencies): Promise<string | undefined> =>
  (dependencies.audience ?? noPayrollAudience).ownEmployment();

export const readMyPayslipsHandler = (
  dependencies: PayrollDependencies,
): QueryHandler<ReadMyPayslips, OwnPayslipsView> => ({
  queryName: 'payroll.my-payslips',
  permission: PayrollPermissions.readOwn,

  handle: async () => {
    const own = await ownEmployment(dependencies);

    if (own === undefined) return success({ items: [] });

    return dependencies.unitOfWork.execute(async (transaction) => {
      const results = await dependencies.stores.results.finalizedForEmployment(
        transaction,
        own,
        MAX_OWN_PAYSLIPS,
      );
      const items: OwnPayslipSummary[] = [];
      // A run or a period shared by several results (a correction, an off-cycle run in the same
      // month) is read once rather than once per payslip.
      const runs = new Map<string, ReturnType<typeof dependencies.stores.runs.byId>>();
      const periods = new Map<string, ReturnType<typeof dependencies.stores.periods.byId>>();
      const once = <T>(cache: Map<string, T>, id: string, read: () => T): T => {
        const known = cache.get(id);

        if (known !== undefined) return known;

        const reading = read();
        cache.set(id, reading);
        return reading;
      };

      for (const result of results) {
        // Re-checked rather than trusted: an access decision should not rest on a store filter.
        if (result.employmentId !== own) continue;

        const run = await once(runs, result.payrollRunId, () =>
          dependencies.stores.runs.byId(transaction, result.payrollRunId),
        );

        if (run?.finalizedAt === undefined) continue;

        const period = await once(periods, run.payrollPeriodId, () =>
          dependencies.stores.periods.byId(transaction, run.payrollPeriodId),
        );

        if (period !== undefined) items.push(summaryOf(result, period));
      }
      return success({ items });
    });
  },
});

export const readMyPayslipHandler = (
  dependencies: PayrollDependencies,
): QueryHandler<ReadMyPayslip, OwnPayslipView> => ({
  queryName: 'payroll.my-payslip',
  permission: PayrollPermissions.readOwn,

  handle: async (query) => {
    const own = await ownEmployment(dependencies);

    if (own === undefined) return notFound<OwnPayslipView>('payroll-result');

    const mine = await dependencies.unitOfWork.execute(async (transaction) => {
      const result = await dependencies.stores.results.byId(transaction, query.payrollResultId);

      return result !== undefined && result.employmentId === own;
    });

    if (!mine) return notFound<OwnPayslipView>('payroll-result');

    const found = await readPayslipHandler(dependencies).handle({
      queryName: 'payroll.payslip',
      payrollResultId: query.payrollResultId,
    });

    if (!found.ok || found.value.employmentId !== own || !found.value.finalized) {
      return notFound<OwnPayslipView>('payroll-result');
    }
    return success(ownView(found.value));
  },
});

const summaryOf = (
  result: PayrollResultState,
  period: {
    readonly code: string;
    readonly periodStart: string;
    readonly periodEnd: string;
    readonly paymentDate: string;
  },
): OwnPayslipSummary => {
  const view = resultView(result, true);

  return {
    payrollResultId: result.payrollResultId,
    periodCode: period.code,
    periodStart: period.periodStart,
    periodEnd: period.periodEnd,
    paymentDate: period.paymentDate,
    currencyCode: result.currencyCode,
    currencyExponent: result.currencyExponent,
    gross: view.gross,
    totalDeductions: view.totalDeductions,
    net: view.net,
  };
};

export const ownView = (payslip: PayslipView): OwnPayslipView => ({
  payrollResultId: payslip.payrollResultId,
  periodCode: payslip.periodCode,
  periodStart: payslip.periodStart,
  periodEnd: payslip.periodEnd,
  paymentDate: payslip.paymentDate,
  currencyCode: payslip.currencyCode,
  currencyExponent: payslip.currencyExponent,
  gross: payslip.gross,
  totalDeductions: payslip.totalDeductions,
  net: payslip.net,
  earnings: payslip.earnings.map((line) => ownLine(line.earningLineId, line.componentCode, line)),
  deductions: payslip.deductions.map((line) =>
    ownLine(line.deductionLineId, line.deductionCode, line),
  ),
});

const ownLine = (
  lineId: string,
  code: string,
  line: EarningLineView | DeductionLineView,
): OwnPayslipLine => {
  const statutory = line.detail.statutory;

  return {
    lineId,
    code,
    amount: line.amount,
    ...(statutory === undefined
      ? {}
      : {
          statutory: {
            explanationEn: statutory.explanationEn,
            explanationAr: statutory.explanationAr,
            flaggedForReview: statutory.warnings.length > 0,
            ...definedOnly({
              contributionWageMinor: statutory.contributionWageMinor,
              employeeRateBasisPoints: statutory.employeeRateBasisPoints,
              employerRateBasisPoints: statutory.employerRateBasisPoints,
              employerContributionMinor: statutory.employerContributionMinor,
            }),
          },
        }),
  };
};

const definedOnly = <TValue extends Record<string, unknown>>(value: TValue): Partial<TValue> =>
  Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as Partial<TValue>;
