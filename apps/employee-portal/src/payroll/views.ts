/**
 * The shapes the payslip routes answer with, imported from Payroll's published contracts so a change
 * there is a compile error here rather than a blank cell.
 */
import type { DeductionLineView, EarningLineView, PayslipView } from '@work/payroll/contracts';

export type { DeductionLineView, EarningLineView, PayslipView };

/** One row of "my payslips", as `GET /me/payroll/payslips` lists it. */
export interface OwnPayslipSummary {
  readonly payrollResultId: string;
  readonly periodCode: string;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly paymentDate: string;
  readonly currencyCode: string;
  readonly currencyExponent: number;
  readonly gross: { readonly amount: string };
  readonly totalDeductions: { readonly amount: string };
  readonly net: { readonly amount: string };
}
