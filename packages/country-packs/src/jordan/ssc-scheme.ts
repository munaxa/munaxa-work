/** The shape of a Social Security scheme, shared by `ssc-rules.ts` and the rules kept beside it. */

export type SscCategory =
  | 'private_sector'
  | 'public_sector_civil'
  | 'military_security'
  | 'retirement_law_member'
  | 'small_new_firm_under_28'
  | 'outside_ssc_other';

export interface SscBranchRates {
  readonly employeeOldAgeDisabilityDeath: bigint;
  readonly employeeUnemployment: bigint;
  readonly employerOldAgeDisabilityDeath: bigint;
  readonly employerWorkInjury: bigint;
  readonly employerMaternity: bigint;
  readonly employerUnemployment: bigint;
}

export interface SscScheme {
  readonly category: SscCategory;
  /** False where the law excludes the person from SSC contributions altogether. */
  readonly contributes: boolean;
  readonly rates: SscBranchRates;
  readonly ceiling: 'general' | 'military';
}
