/**
 * The calculation trace: every figure on a payslip with the rule, the article and the arithmetic
 * that produced it, in English and Arabic.
 *
 * A trace step is written while calculating, not reconstructed afterwards, so the explanation an
 * employee reads is the calculation that ran.
 */
export interface TraceStep {
  readonly ruleId: string;
  readonly article: string;
  /** What was computed, e.g. "5% × 416.000". */
  readonly en: string;
  readonly ar: string;
  readonly amountMinor?: bigint;
}

/** A condition a payroll administrator must look at. Never silently resolved. */
export interface Warning {
  readonly code: string;
  readonly en: string;
  readonly ar: string;
  /** `blocking` means the figure it concerns was not produced. */
  readonly severity: 'info' | 'review' | 'blocking';
}
