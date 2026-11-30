import { success, type Query, type QueryHandler } from '@work/kernel';

import { notFound } from './payroll-context.js';
import { noPayrollAudience } from './payroll-audience-port.js';
import { PayrollPermissions } from './payroll-permissions.js';
import { readPayslipHandler } from './result-queries.js';
import type { MoneyAmountView } from '../domain/money-amount.js';
import type { PayslipView } from '../contracts/views.js';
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
 * an identifier confirms nothing.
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

    const results = await dependencies.unitOfWork.execute((transaction) =>
      dependencies.stores.results.finalizedForEmployment(transaction, own, MAX_OWN_PAYSLIPS),
    );
    const items: OwnPayslipSummary[] = [];

    for (const result of results) {
      const payslip = await readPayslipHandler(dependencies).handle({
        queryName: 'payroll.payslip',
        payrollResultId: result.payrollResultId,
      });

      if (payslip.ok && payslip.value.finalized) items.push(summaryOf(payslip.value));
    }
    return success({ items });
  },
});

export const readMyPayslipHandler = (
  dependencies: PayrollDependencies,
): QueryHandler<ReadMyPayslip, PayslipView> => ({
  queryName: 'payroll.my-payslip',
  permission: PayrollPermissions.readOwn,

  handle: async (query) => {
    const own = await ownEmployment(dependencies);
    const found = await readPayslipHandler(dependencies).handle({
      queryName: 'payroll.payslip',
      payrollResultId: query.payrollResultId,
    });

    if (!found.ok) return found;
    if (own === undefined || found.value.employmentId !== own || !found.value.finalized) {
      return notFound<PayslipView>('payroll-result');
    }
    return found;
  },
});

const summaryOf = (payslip: PayslipView): OwnPayslipSummary => ({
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
});
