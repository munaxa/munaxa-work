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
     * The wage subject to contributions as reported to SSC, **per year** (Coverage Bylaw 14/2015
     * Art. 14): the January wage, or for someone who joined later in the year the wage of the
     * joining month. Used only for its own year: a 2026 figure is never carried into 2027
     * (independent audit 9 Dec 2026, N-6). Without one for the year, the engine derives the wage
     * from the fixed components and asks for review if pay changed after January.
     */
    readonly contributionWages?: readonly SscYearWage[];
    /**
     * Recorded before 9 Dec 2026 with no year. **Ignored** (it would have carried into every later
     * year) and flagged for review until the wage is recorded for the year.
     */
    readonly reportedContributionWageMinor?: bigint;
    /**
     * What SSC counts for paying the employee to use a car for work (Bylaw Art. 11(B)): the cash
     * transport allowance of same-grade peers who do not use a car, or where there are none the
     * amount SSC set (at most 5% of the wage). Replaces the car payment itself in the SSC wage.
     */
    readonly carUseSscAmountMinor?: bigint;
    /**
     * Insured before 1/5/2010 with a wage of JOD 5,000 or less then: the ceiling is JOD 5,000
     * instead of the general one (Bylaw Art. 14(د)(1)).
     */
    readonly insuredBefore20100501?: boolean;
    /**
     * Insured before 1/5/2010 with a wage **above** JOD 5,000 then: that wage stays frozen as the
     * contribution wage (Bylaw Art. 14(د)(2)). The frozen amount is not modelled, so payroll for
     * this person is refused until it is calculated by hand.
     */
    readonly grandfathered2009Ceiling?: boolean;
  };
}

/** The SSC contribution wage reported for one calendar year. */
export interface SscYearWage {
  readonly year: number;
  readonly wageMinor: bigint;
}

/**
 * A starting profile for tests and worked examples. **Payroll never applies it on its own**: an
 * employee with no recorded profile is blocked (independent audit 9 Dec 2026, finding 2).
 *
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
