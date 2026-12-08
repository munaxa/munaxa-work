/**
 * The public contract of Loans: what the API, the portals and Payroll may depend on. A breaking
 * change here needs an ADR.
 */
export type {
  LoanPageView,
  LoanTermsView,
  LoanView,
  MoneyView,
  RepaymentView,
  UpcomingView,
} from './views.js';
