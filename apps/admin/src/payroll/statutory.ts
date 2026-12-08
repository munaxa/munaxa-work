import { apiOutcome, type ApiOutcome } from '../shell/api-request';

/**
 * The Jordan statutory profile of one job (munaxa-work#74): what income tax and Social Security
 * need to know about the employee that a contract does not say.
 *
 * Amounts travel as strings of fils (`"1500000"` is JOD 1,500.000). The screen takes dinars, as
 * people write them, and converts exactly: no floating point touches a fils.
 */

export const PROFILE_READ = 'payroll.read-result';
export const PROFILE_MANAGE = 'payroll.manage';

export const SSC_CATEGORIES = [
  'private_sector',
  'public_sector_civil',
  'military_security',
  'retirement_law_member',
  'small_new_firm_under_28',
  'outside_ssc_other',
] as const;

export interface JordanProfile {
  readonly residency: 'resident' | 'non_resident';
  readonly nationality: 'jordanian' | 'non_jordanian';
  readonly familyStatusCertificateFiled: boolean;
  readonly claimsDependantsExemption: boolean;
  readonly dependantsShareBasisPoints?: number;
  readonly dependantsResideInJordan?: boolean;
  readonly documentedCosts?: {
    readonly taxpayerMinor?: string;
    readonly spouseMinor?: string;
    readonly childrenMinor?: readonly string[];
  };
  readonly certifiedDisabilityPersons?: number;
  readonly fullyExemptDisability?: boolean;
  readonly ssc: {
    readonly category: (typeof SSC_CATEGORIES)[number];
    readonly hazardousOccupation?: boolean;
    readonly reportedContributionWageMinor?: string;
    readonly grandfathered2009Ceiling?: boolean;
  };
}

export interface RecordedProfile {
  readonly employmentId: string;
  readonly countryCode: string;
  readonly profileVersion: number;
  readonly profile: JordanProfile;
  readonly recordedAt: string;
  readonly recordedBy: string;
}

/** What Payroll applies when nothing is recorded: the personal exemption only, private sector. */
export const DEFAULT_PROFILE: JordanProfile = {
  residency: 'resident',
  nationality: 'jordanian',
  familyStatusCertificateFiled: false,
  claimsDependantsExemption: false,
  ssc: { category: 'private_sector' },
};

export const profilePath = (employmentId: string): string =>
  `/payroll/employments/${encodeURIComponent(employmentId)}/statutory-profiles/JO`;

/** The recorded profile, or `missing` when the default still applies. */
export const loadStatutoryProfile = (employmentId: string): Promise<ApiOutcome<RecordedProfile>> =>
  apiOutcome<RecordedProfile>(profilePath(employmentId));
