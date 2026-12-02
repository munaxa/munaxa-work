import leaveAr from '@work/leave/locales/ar.json';
import leaveEn from '@work/leave/locales/en.json';

import portalAr from '../../locales/ar.json';
import portalEn from '../../locales/en.json';

/**
 * The reader's language: English or Arabic, chosen with `?lang=`.
 *
 * The portal's own words come from its catalogue; leave states and refusal reasons come from Leave's,
 * so a refusal reads the same here as on the administration screens.
 */

export const LANGUAGES = ['en', 'ar'] as const;
export type Language = (typeof LANGUAGES)[number];

export const isLanguage = (value: string | undefined): value is Language =>
  value === 'en' || value === 'ar';

export const directionOf = (language: Language): 'ltr' | 'rtl' =>
  language === 'ar' ? 'rtl' : 'ltr';

export const otherThan = (language: Language): Language => (language === 'ar' ? 'en' : 'ar');

const CATALOGUES: Record<Language, readonly unknown[]> = {
  en: [portalEn, leaveEn],
  ar: [portalAr, leaveAr],
};

export type Translate = (key: string, values?: Readonly<Record<string, string>>) => string;

const lookup = (catalogue: unknown, key: string): string | undefined => {
  let value: unknown = catalogue;

  for (const segment of key.split('.')) {
    if (typeof value !== 'object' || value === null) return undefined;
    value = (value as Record<string, unknown>)[segment];
  }
  return typeof value === 'string' ? value : undefined;
};

const interpolate = (text: string, values: Readonly<Record<string, string>>): string =>
  text.replace(/\{(\w+)\}/g, (whole, name: string) => values[name] ?? whole);

export const translator =
  (language: Language): Translate =>
  (key, values = {}) => {
    for (const catalogue of CATALOGUES[language]) {
      const found = lookup(catalogue, key);

      if (found !== undefined) return interpolate(found, values);
    }
    return key;
  };

/** A bilingual name in the reader's language, falling back to the other one. */
export const named = (
  name: { readonly en?: string; readonly ar?: string } | undefined,
  language: Language,
): string | undefined => name?.[language] ?? name?.[otherThan(language)];

/**
 * A request's length in working days, from its own day rows: each row's minutes over the minutes
 * that date was expected to be worked. Nothing assumed about how long a day is.
 */
export const requestDays = (
  days: readonly { readonly minutes: number; readonly expectedMinutes: number }[],
  totalMinutes = 0,
): string =>
  // A rejected, withdrawn or cancelled request has released its dates, so it lists no days: its
  // recorded total, in days of eight hours, says how long it was.
  days.length === 0 && totalMinutes > 0
    ? rounded(totalMinutes / 480)
    : rounded(
        days.reduce(
          (sum, day) => sum + (day.expectedMinutes > 0 ? day.minutes / day.expectedMinutes : 0),
          0,
        ),
      );

/** A balance in hours. A balance has no day length of its own, so none is invented for it. */
export const hoursOf = (minutes: number): string => rounded(minutes / 60);

/**
 * Leave keeps day-based balances as minutes against an eight-hour day (the admin's
 * `MINUTES_PER_DAY`). Shown in days, as the policy was written (new-customer walkthrough E13).
 */
export const MINUTES_PER_DAY = 480;
export const daysOf = (minutes: number): string => rounded(minutes / MINUTES_PER_DAY);

const rounded = (value: number): string => (Math.round(value * 10) / 10).toString();
