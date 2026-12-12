/**
 * The company provident fund as Payroll publishes it (ADR-0100): the fund's terms, newest first,
 * and who is in it. Read with `payroll.manage`.
 */
export interface ProvidentFundTermsView {
  readonly fundVersion: number;
  /** 1% = 100. */
  readonly employeeBasisPoints: number;
  readonly employerBasisPoints: number;
  /** `basic` (the basic salary only) or `fixed_pay` (all fixed monthly pay). */
  readonly base: string;
  readonly effectiveFrom: string;
  readonly recordedAt: string;
  readonly recordedBy: string;
}

export interface ProvidentMemberView {
  readonly employmentId: string;
  readonly memberVersion: number;
  readonly joinedOn: string;
  readonly leftOn?: string;
  readonly recordedAt: string;
  readonly recordedBy: string;
}

export interface ProvidentFundView {
  /** Newest first; empty until the company sets the fund up. */
  readonly terms: readonly ProvidentFundTermsView[];
  /** The latest membership of everybody who is or was in the fund. */
  readonly members: readonly ProvidentMemberView[];
  /** Every recorded membership version, newest first, for the pay audit (security review L-4). */
  readonly memberChanges: readonly ProvidentMemberView[];
}

/** What a provident fund payslip line records: the base, both percentages, the company's share. */
export interface ProvidentLineDetailView {
  readonly fundVersion: number;
  readonly base: string;
  readonly baseAmountMinor: string;
  readonly employeeBasisPoints: number;
  readonly employerBasisPoints: number;
  readonly employerContributionMinor: string;
}
