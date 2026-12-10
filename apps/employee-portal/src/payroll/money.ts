/**
 * Exact money for display: minor units as a decimal string, never a JavaScript number, so a large
 * figure cannot lose a fils on the way to the page.
 */
export const fromMinor = (minor: string, exponent: number): string | undefined => {
  if (!/^-?\d+$/.test(minor) || !Number.isInteger(exponent) || exponent < 0 || exponent > 6) {
    return undefined;
  }

  const negative = minor.startsWith('-');
  const digits = (negative ? minor.slice(1) : minor).padStart(exponent + 1, '0');
  const whole = digits.slice(0, digits.length - exponent).replace(/^0+(?=\d)/, '');
  const fraction = exponent === 0 ? '' : `.${digits.slice(digits.length - exponent)}`;

  return `${negative ? '-' : ''}${whole}${fraction}`;
};

/** Basis points as a percentage: 750 is "7.5". */
export const percentOf = (basisPoints: number): string =>
  (Math.round(basisPoints) / 100).toString();

/**
 * An amount as people read it: thousands grouped with commas and the currency after it,
 * "1,313.500 JOD". Works on the decimal string, never a JavaScript number, so no fils is lost; an
 * amount that is not a plain decimal is shown as it came.
 */
export const moneyText = (amount: string | undefined, currency: string | undefined): string => {
  if (amount === undefined || amount === '') return '—';
  const match = /^(-?)(\d+)(\.\d+)?$/.exec(amount.trim());
  const grouped =
    match === null
      ? amount
      : `${match[1] ?? ''}${(match[2] ?? '').replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${match[3] ?? ''}`;

  return currency === undefined || currency === '' ? grouped : `${grouped} ${currency}`;
};
