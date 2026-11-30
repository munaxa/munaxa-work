import type { SscCategory } from './rules.js';
import type { JordanEmployeeProfile } from './profile.js';

/**
 * The Jordan profile as a stored JSON document, and the two conversions around it.
 *
 * Payroll stores the profile as JSON, so amounts travel as **strings of fils** (`"1500000"` is
 * JOD 1,500.000): a JSON number cannot carry a `bigint`, and a float would round a fils away.
 * Unknown keys are refused rather than ignored, so a misspelt field is a 400 naming it rather than
 * an exemption that silently never applies.
 *
 * `parseJordanProfile` is the validator Payroll calls before storing, and the same function reads
 * the stored document back at calculation time. One parser on both sides means a profile that was
 * accepted is a profile the calculation understands.
 */

export type JordanProfileCheck =
  | { readonly ok: true; readonly profile: Readonly<Record<string, unknown>> }
  | { readonly ok: false; readonly fields: readonly string[] };

export const SSC_CATEGORIES: readonly SscCategory[] = [
  'private_sector',
  'public_sector_civil',
  'military_security',
  'retirement_law_member',
  'small_new_firm_under_28',
];

const TOP_LEVEL = new Set([
  'residency',
  'nationality',
  'familyStatusCertificateFiled',
  'claimsDependantsExemption',
  'dependantsShareBasisPoints',
  'dependantsResideInJordan',
  'documentedCosts',
  'certifiedDisabilityPersons',
  'fullyExemptDisability',
  'ssc',
]);
const COSTS = new Set(['taxpayerMinor', 'spouseMinor', 'childrenMinor']);
const SSC = new Set([
  'category',
  'hazardousOccupation',
  'reportedContributionWageMinor',
  'grandfathered2009Ceiling',
]);

/** Fils as a decimal string, at most JOD 10 million: generous, and well inside a bigint. */
const FILS = /^(0|[1-9]\d{0,9})$/;
const MAX_CHILDREN = 20;
const MAX_DISABILITY_PERSONS = 20;

type Document = Readonly<Record<string, unknown>>;

const isDocument = (value: unknown): value is Document =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isFils = (value: unknown): value is string => typeof value === 'string' && FILS.test(value);

const isCount = (value: unknown, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max;

const unknownKeys = (document: Document, allowed: Set<string>, prefix: string): string[] =>
  Object.keys(document)
    .filter((key) => !allowed.has(key))
    .map((key) => `${prefix}${key}`);

/** Each field the document gets wrong, by its path (`profile.ssc.category`). */
const failuresOf = (document: Document): string[] => {
  const failures = unknownKeys(document, TOP_LEVEL, 'profile.');
  const fail = (field: string, ok: boolean): void => {
    if (!ok) failures.push(`profile.${field}`);
  };
  const optional = (field: string, ok: (value: unknown) => boolean): void => {
    if (document[field] !== undefined) fail(field, ok(document[field]));
  };

  fail('residency', document.residency === 'resident' || document.residency === 'non_resident');
  fail(
    'nationality',
    document.nationality === 'jordanian' || document.nationality === 'non_jordanian',
  );
  fail('familyStatusCertificateFiled', typeof document.familyStatusCertificateFiled === 'boolean');
  fail('claimsDependantsExemption', typeof document.claimsDependantsExemption === 'boolean');
  optional('dependantsShareBasisPoints', (value) => isCount(value, 10_000));
  optional('dependantsResideInJordan', (value) => typeof value === 'boolean');
  optional('certifiedDisabilityPersons', (value) => isCount(value, MAX_DISABILITY_PERSONS));
  optional('fullyExemptDisability', (value) => typeof value === 'boolean');

  const costs = document.documentedCosts;
  if (costs !== undefined) {
    if (!isDocument(costs)) failures.push('profile.documentedCosts');
    else failures.push(...costFailures(costs));
  }

  const ssc = document.ssc;
  if (!isDocument(ssc)) failures.push('profile.ssc');
  else failures.push(...sscFailures(ssc));

  return failures;
};

const costFailures = (costs: Document): string[] => {
  const failures = unknownKeys(costs, COSTS, 'profile.documentedCosts.');
  for (const field of ['taxpayerMinor', 'spouseMinor']) {
    if (costs[field] !== undefined && !isFils(costs[field])) {
      failures.push(`profile.documentedCosts.${field}`);
    }
  }
  const children = costs.childrenMinor;
  if (
    children !== undefined &&
    !(Array.isArray(children) && children.length <= MAX_CHILDREN && children.every(isFils))
  ) {
    failures.push('profile.documentedCosts.childrenMinor');
  }
  return failures;
};

const sscFailures = (ssc: Document): string[] => {
  const failures = unknownKeys(ssc, SSC, 'profile.ssc.');
  if (!SSC_CATEGORIES.includes(ssc.category as SscCategory)) failures.push('profile.ssc.category');
  for (const field of ['hazardousOccupation', 'grandfathered2009Ceiling']) {
    if (ssc[field] !== undefined && typeof ssc[field] !== 'boolean') {
      failures.push(`profile.ssc.${field}`);
    }
  }
  if (
    ssc.reportedContributionWageMinor !== undefined &&
    !isFils(ssc.reportedContributionWageMinor)
  ) {
    failures.push('profile.ssc.reportedContributionWageMinor');
  }
  return failures;
};

/** Payroll's validator for `JO`: the document as stored, or every field it gets wrong. */
export const parseJordanProfile = (document: unknown): JordanProfileCheck => {
  if (!isDocument(document)) return { ok: false, fields: ['profile'] };

  const failures = failuresOf(document);
  if (failures.length > 0) return { ok: false, fields: failures };

  // A structured clone through JSON: what is stored is exactly what was checked.
  return { ok: true, profile: JSON.parse(JSON.stringify(document)) as Document };
};

const filsOf = (value: unknown): bigint | undefined =>
  typeof value === 'string' ? BigInt(value) : undefined;

/** Only the keys that are present, because `exactOptionalPropertyTypes` separates absent from undefined. */
const defined = (record: Readonly<Record<string, unknown>>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined));

/**
 * The engine's profile from a stored document, or `undefined` when the document no longer passes
 * the parser (a rule tightened after it was recorded). The caller refuses to calculate rather than
 * fall back to the default, because the default would quietly drop an exemption somebody recorded.
 */
export const jordanProfileFromDocument = (document: unknown): JordanEmployeeProfile | undefined => {
  const checked = parseJordanProfile(document);
  if (!checked.ok) return undefined;

  const profile = checked.profile;
  const ssc = profile.ssc as Document;
  const costs = profile.documentedCosts as Document | undefined;

  const engine = defined({
    residency: profile.residency as JordanEmployeeProfile['residency'],
    nationality: profile.nationality as JordanEmployeeProfile['nationality'],
    familyStatusCertificateFiled: profile.familyStatusCertificateFiled as boolean,
    claimsDependantsExemption: profile.claimsDependantsExemption as boolean,
    dependantsShareBasisPoints: profile.dependantsShareBasisPoints as number | undefined,
    dependantsResideInJordan: profile.dependantsResideInJordan as boolean | undefined,
    documentedCosts:
      costs === undefined
        ? undefined
        : defined({
            taxpayerMinor: filsOf(costs.taxpayerMinor),
            spouseMinor: filsOf(costs.spouseMinor),
            childrenMinor: (costs.childrenMinor as string[] | undefined)?.map((c) => BigInt(c)),
          }),
    certifiedDisabilityPersons: profile.certifiedDisabilityPersons as number | undefined,
    fullyExemptDisability: profile.fullyExemptDisability as boolean | undefined,
    ssc: defined({
      category: ssc.category as SscCategory,
      hazardousOccupation: ssc.hazardousOccupation as boolean | undefined,
      reportedContributionWageMinor: filsOf(ssc.reportedContributionWageMinor),
      grandfathered2009Ceiling: ssc.grandfathered2009Ceiling as boolean | undefined,
    }),
  });

  // Every field was checked by the parser above; the cast restates what it established.
  return engine as unknown as JordanEmployeeProfile;
};
