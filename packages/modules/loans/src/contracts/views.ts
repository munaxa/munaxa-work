/** Money as the API states it: minor units as a decimal string, never a float. */
export interface MoneyView {
  readonly amountMinor: string;
  readonly currencyCode: string;
  readonly currencyExponent: number;
}

export interface RepaymentView {
  /** `YYYY-MM`: the pay month it was taken in. */
  readonly period: string;
  readonly amount: MoneyView;
}

export interface UpcomingView {
  readonly period: string;
  readonly amount: MoneyView;
}

/** One loan or advance, where it stands, and its schedule. */
export interface LoanView {
  readonly loanId: string;
  readonly employmentId: string;
  readonly kind: string;
  readonly amount: MoneyView;
  readonly instalmentCount: number;
  readonly instalment: MoneyView;
  readonly firstPeriod: string;
  readonly note?: string;
  readonly state: string;
  readonly recordedAt: string;
  readonly cancelledAt?: string;
  readonly cancelReason?: string;
  readonly version: number;
  /** False when Payroll could not be asked: repaid and remaining are then absent, never zero. */
  readonly repaymentsKnown: boolean;
  readonly repaid?: MoneyView;
  readonly remaining?: MoneyView;
  readonly repayments: readonly RepaymentView[];
  readonly upcoming: readonly UpcomingView[];
}

export interface LoanPageView {
  readonly items: readonly LoanView[];
  readonly total: number;
}

/** What Payroll reads for a run: terms only. */
export interface LoanTermsView {
  readonly loanId: string;
  readonly employmentId: string;
  readonly kind: string;
  readonly currencyCode: string;
  readonly currencyExponent: number;
  readonly amountMinor: string;
  readonly instalmentMinor: string;
}
