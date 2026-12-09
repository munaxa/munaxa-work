import { flag, optionalText, text } from '../shell/form-data';

import { SSC_CATEGORIES, type JordanProfile } from './statutory';

/**
 * The statutory profile form, read back into the document Payroll stores. Amounts are typed in
 * dinars, as people write them (with Arabic digits too), and become fils exactly.
 */

/** Dinars as typed ("1,500", "1500.5", "٢٥٠") to fils, exactly; `null` when it is not an amount. */
export const filsOf = (typed: string): string | null => {
  const western = typed
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[,\s٬]/g, '')
    .replace('٫', '.');
  const match = /^(\d{1,7})(?:\.(\d{1,3}))?$/.exec(western);
  if (match === null) return null;
  const fils = `${match[1] ?? '0'}${(match[2] ?? '').padEnd(3, '0')}`.replace(/^0+(?=\d)/, '');
  return fils;
};

/** Fils back to dinars with three decimals, for a form field. */
export const dinarsOf = (fils: string | undefined): string | undefined => {
  if (fils === undefined || !/^\d+$/.test(fils)) return undefined;
  const padded = fils.padStart(4, '0');
  return `${padded.slice(0, -3)}.${padded.slice(-3)}`;
};

const whole = (form: FormData, name: string, max: number): number | undefined | null => {
  const typed = optionalText(form, name);
  if (typed === undefined) return undefined;
  const value = Number(typed);
  return Number.isInteger(value) && value >= 0 && value <= max ? value : null;
};

const amount = (form: FormData, name: string): string | undefined | null => {
  const typed = optionalText(form, name);
  return typed === undefined ? undefined : filsOf(typed);
};

export type ProfileFromForm =
  | { readonly ok: true; readonly profile: JordanProfile }
  | { readonly ok: false; readonly field: string };

const choose = <TValue extends string>(
  value: string,
  allowed: readonly TValue[],
  fallback: TValue,
): TValue => ((allowed as readonly string[]).includes(value) ? (value as TValue) : fallback);

/** `{ key: value }`, or nothing when the value was left blank. */
const when = <TKey extends string, TValue>(
  key: TKey,
  value: TValue | undefined,
): Partial<Record<TKey, TValue>> =>
  value === undefined ? {} : ({ [key]: value } as Record<TKey, TValue>);

const AMOUNTS = ['taxpayer', 'spouse', 'child1', 'child2', 'child3', 'carUseSscAmount'] as const;
type Amounts = Readonly<Record<(typeof AMOUNTS)[number], string | undefined>>;

/** Every amount in fils, or the first one that is not an amount. */
const amountsOf = (form: FormData): Amounts | string => {
  const read = AMOUNTS.map((name) => [name, amount(form, name)] as const);
  const bad = read.find(([, value]) => value === null);
  return bad === undefined ? (Object.fromEntries(read) as Amounts) : bad[0];
};

const shareOf = (form: FormData): number | undefined | null => {
  const share = optionalText(form, 'dependantsSharePercent');
  if (share === undefined) return undefined;
  const basisPoints = Math.round(Number(share) * 100);
  return basisPoints >= 0 && basisPoints <= 10_000 ? basisPoints : null;
};

const costsOf = (fils: Amounts): JordanProfile['documentedCosts'] => {
  const children = [fils.child1, fils.child2, fils.child3].filter(
    (value): value is string => value !== undefined,
  );
  const costs = {
    ...when('taxpayerMinor', fils.taxpayer),
    ...when('spouseMinor', fils.spouse),
    ...when('childrenMinor', children.length === 0 ? undefined : children),
  };
  return Object.keys(costs).length === 0 ? undefined : costs;
};

/** The most yearly-wage rows the form reads back: a working life, and a bound on the input. */
export const MAX_WAGE_ROWS = 60;

type YearWages = NonNullable<JordanProfile['ssc']['contributionWages']>;

/**
 * The yearly Social Security wages typed in rows `sscWageYear{n}` / `sscWage{n}`. A row with both
 * blank is skipped; a row with one of them, a year out of range or a year twice is refused.
 */
const yearWagesOf = (form: FormData): YearWages | string => {
  const rows = Math.min(optionalWhole(form, 'sscWageRows') ?? 0, MAX_WAGE_ROWS);
  const read: { year: number; wageMinor: string }[] = [];
  for (let row = 1; row <= rows; row += 1) {
    const entry = yearWageRow(form, row);
    if (entry === undefined) continue;
    if (typeof entry === 'string') return entry;
    if (read.some((seen) => seen.year === entry.year)) return 'sscWageDuplicate';
    read.push(entry);
  }
  return read.sort((a, b) => b.year - a.year);
};

/** One row: nothing when both are blank, the entry, or the field that is wrong. */
const yearWageRow = (
  form: FormData,
  row: number,
): { year: number; wageMinor: string } | string | undefined => {
  const year = optionalText(form, `sscWageYear${row}`);
  const wage = optionalText(form, `sscWage${row}`);
  if (year === undefined && wage === undefined) return undefined;
  const value = Number(year);
  if (!Number.isInteger(value) || value < 1980 || value > 2100) return 'sscWageYear';
  const fils = wage === undefined ? null : filsOf(wage);
  return fils === null ? 'sscWage' : { year: value, wageMinor: fils };
};

const optionalWhole = (form: FormData, name: string): number | undefined => {
  const value = Number(optionalText(form, name));
  return Number.isInteger(value) && value >= 0 ? value : undefined;
};

const sscOf = (form: FormData, fils: Amounts, wages: YearWages): JordanProfile['ssc'] => ({
  category: choose(text(form, 'sscCategory'), SSC_CATEGORIES, 'private_sector'),
  hazardousOccupation: flag(form, 'hazardousOccupation'),
  ...when('contributionWages', wages.length === 0 ? undefined : wages),
  ...when('carUseSscAmountMinor', fils.carUseSscAmount),
  insuredBefore20100501: flag(form, 'insuredBefore20100501'),
  grandfathered2009Ceiling: flag(form, 'grandfathered2009Ceiling'),
});

/** The submitted form as the profile document, or the first field that is not a valid value. */
export const profileFromForm = (form: FormData): ProfileFromForm => {
  const share = shareOf(form);
  if (share === null) return { ok: false, field: 'dependantsSharePercent' };
  const disability = whole(form, 'certifiedDisabilityPersons', 20);
  if (disability === null) return { ok: false, field: 'certifiedDisabilityPersons' };
  const fils = amountsOf(form);
  if (typeof fils === 'string') return { ok: false, field: fils };
  const wages = yearWagesOf(form);
  if (typeof wages === 'string') return { ok: false, field: wages };

  return {
    ok: true,
    profile: {
      residency: choose(text(form, 'residency'), ['resident', 'non_resident'], 'resident'),
      nationality: choose(text(form, 'nationality'), ['jordanian', 'non_jordanian'], 'jordanian'),
      familyStatusCertificateFiled: flag(form, 'familyStatusCertificateFiled'),
      claimsDependantsExemption: flag(form, 'claimsDependantsExemption'),
      ...when('dependantsShareBasisPoints', share),
      dependantsResideInJordan: flag(form, 'dependantsResideInJordan'),
      ...when('documentedCosts', costsOf(fils)),
      ...when('certifiedDisabilityPersons', disability),
      fullyExemptDisability: flag(form, 'fullyExemptDisability'),
      ssc: sscOf(form, fils, wages),
    },
  };
};
