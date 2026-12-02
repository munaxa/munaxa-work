/**
 * Currency facts the payroll forms need, kept out of the components so a server action can use
 * them too.
 *
 * The exponent is derived from the currency code on the server, never read back from a form: a
 * hidden field is whatever the sender wants it to be, and an exponent of a hundred million turned
 * `10n ** exponent` into seconds of CPU on the shared admin server (security review 2 Dec, M-2).
 */

/** Currencies whose minor unit is a thousandth (ADR-0061); everything else here is a hundredth. */
const THOUSANDTHS = new Set(['JOD', 'KWD', 'BHD', 'OMR', 'TND', 'LYD', 'IQD']);

export const exponentOf = (currencyCode: string): number => (THOUSANDTHS.has(currencyCode) ? 3 : 2);

/** An ISO 4217 code: three capital letters. */
export const isCurrencyCode = (value: string): boolean => /^[A-Z]{3}$/.test(value);

/** What a deduction may be, as the form offers it. */
export const DEDUCTION_SOURCES = [
  'voluntary',
  'loan_advance',
  'benefit',
  'payroll_adjustment',
] as const;

/** Whole units a typed amount may carry: far beyond any deduction, far below a slow BigInt. */
const MOST_WHOLE_DIGITS = 12;

/**
 * Minor units from an amount typed in major units ("12.5" JOD is "12500"), or undefined when the
 * amount is not a plain non-negative number with no more decimals than the currency has.
 */
export const minorUnits = (amount: string, currencyCode: string): string | undefined => {
  const exponent = exponentOf(currencyCode);
  const match = new RegExp(`^(\\d{1,${MOST_WHOLE_DIGITS}})(?:\\.(\\d{1,${exponent}}))?$`).exec(
    amount,
  );
  if (match === null) return undefined;
  const [, whole = '0', fraction = ''] = match;
  return (
    BigInt(whole) * 10n ** BigInt(exponent) +
    BigInt(fraction.padEnd(exponent, '0'))
  ).toString();
};
