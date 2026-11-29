import type { SscCategory } from './rules.js';

/**
 * What the law needs to know about one employee that a contract does not say.
 *
 * Every field maps to a legal condition, and every claim that the law makes conditional on proof
 * says so: the dependants exemption needs the family-status certificate (Instructions Art. 5),
 * the additional exemptions need invoices in the beneficiary's name (Art. 7(ض)), the disability
 * exemption needs the Higher Council certificate (Art. 9). An exemption is granted only when the
 * profile says the condition is met — never because the employee is married.
 */
export interface JordanEmployeeProfile {
  /** 183 days or more in Jordan in the tax year, or a Jordanian civil servant (Law Art. 2). */
  readonly residency: 'resident' | 'non_resident';
  readonly nationality: 'jordanian' | 'non_jordanian';
  /** The family-status certificate (شهادة الحالة العائلية) has been filed with the employer. */
  readonly familyStatusCertificateFiled: boolean;
  /**
   * The employee supports at least one dependant (spouse, child, parent or relative to the second
   * degree) and claims the dependants exemption through this employer.
   */
  readonly claimsDependantsExemption: boolean;
  /**
   * Where two supporters share the dependants exemption, this employee's share in basis points
   * (by documented support ratio, otherwise equal). 10,000 = the whole exemption.
   */
  readonly dependantsShareBasisPoints?: number;
  /** For a non-resident Jordanian: the supported dependants live in Jordan (Law Art. 9). */
  readonly dependantsResideInJordan?: boolean;
  /**
   * Documented annual medical, education, rent, housing-loan interest or Murabaha costs, in fils,
   * as accepted by the employer against invoices. Each is capped by the rule in force.
   */
  readonly documentedCosts?: {
    readonly taxpayerMinor?: bigint;
    readonly spouseMinor?: bigint;
    /** One entry per child; only the first three count. */
    readonly childrenMinor?: readonly bigint[];
  };
  /** People (self, spouse, dependants) with a certified permanent disability. */
  readonly certifiedDisabilityPersons?: number;
  /** Blind or totally occupationally disabled: income exempt under Law Art. 4. Needs proof. */
  readonly fullyExemptDisability?: boolean;

  readonly ssc: {
    readonly category: SscCategory;
    readonly hazardousOccupation?: boolean;
    /**
     * The wage subject to contributions as reported to SSC for the year (the January wage,
     * Coverage Bylaw Art. 14). When absent, the engine derives it from the current fixed
     * components and says so.
     */
    readonly reportedContributionWageMinor?: bigint;
    /** Insured before 15/10/2009 with a wage above JOD 5,000 (Law Art. 20(C)). */
    readonly grandfathered2009Ceiling?: boolean;
  };
}

/**
 * The profile used when an employer has recorded nothing: a resident private-sector employee with
 * no certificate and no claims. It grants only what the law gives without proof — the personal
 * exemption — so the default can only over-withhold, which the annual return refunds.
 */
export const DEFAULT_PROFILE: JordanEmployeeProfile = {
  residency: 'resident',
  nationality: 'jordanian',
  familyStatusCertificateFiled: false,
  claimsDependantsExemption: false,
  ssc: { category: 'private_sector' },
};
