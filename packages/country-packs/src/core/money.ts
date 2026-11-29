/**
 * Exact money for statutory arithmetic: integer minor units and integer basis points, nothing else.
 *
 * A Jordanian dinar has three decimal places (1 JOD = 1,000 fils), so every amount here is a
 * `bigint` count of fils and every rate is a whole number of basis points (7.5% = 750). There is no
 * floating point anywhere in a calculation, so a payslip cannot be wrong by a fraction of a fils
 * because 0.1 has no binary representation.
 */

/** One percent is 100 basis points; a rate of 10,000 basis points is the whole amount. */
export const BASIS_POINTS = 10_000n;

/**
 * `amount × basisPoints / 10,000`, rounded half away from zero to the minor unit.
 *
 * Half-up is the conventional rounding for a contribution or a withholding. No Jordanian text read
 * for this pack states a rounding rule for fils, so the choice is recorded in the trace of every
 * line it affects and listed for specialist confirmation.
 */
export const percentOf = (amountMinor: bigint, basisPoints: bigint): bigint => {
  const numerator = amountMinor * basisPoints;
  const quotient = numerator / BASIS_POINTS;
  const remainder = numerator % BASIS_POINTS;

  if (remainder * 2n >= BASIS_POINTS) return quotient + 1n;
  if (remainder * 2n <= -BASIS_POINTS) return quotient - 1n;
  return quotient;
};

/** `amount / divisor`, rounded half up. Used for the monthly twelfth of an annual exemption. */
export const dividedRounded = (amountMinor: bigint, divisor: bigint): bigint => {
  const quotient = amountMinor / divisor;
  const remainder = amountMinor % divisor;
  return remainder * 2n >= divisor ? quotient + 1n : quotient;
};

/** Down to a whole unit of `unitMinor` (1,000 fils = one dinar). Never below zero. */
export const floorTo = (amountMinor: bigint, unitMinor: bigint): bigint =>
  amountMinor <= 0n ? 0n : (amountMinor / unitMinor) * unitMinor;

export const minOf = (a: bigint, b: bigint): bigint => (a < b ? a : b);
export const maxOf = (a: bigint, b: bigint): bigint => (a > b ? a : b);
export const sumOf = (values: readonly bigint[]): bigint => values.reduce((t, v) => t + v, 0n);

/** Minor units to a decimal string with `exponent` places: 12_500n, 3 → "12.500". */
export const formatMinor = (amountMinor: bigint, exponent: number): string => {
  const negative = amountMinor < 0n;
  const digits = (negative ? -amountMinor : amountMinor).toString().padStart(exponent + 1, '0');
  const whole = digits.slice(0, digits.length - exponent);
  const fraction = digits.slice(digits.length - exponent);
  return `${negative ? '-' : ''}${whole}${exponent > 0 ? `.${fraction}` : ''}`;
};

/** Basis points to a percentage string: 750n → "7.5%", 75n → "0.75%". */
export const formatRate = (basisPoints: bigint): string => {
  const whole = basisPoints / 100n;
  const fraction = (basisPoints % 100n).toString().padStart(2, '0').replace(/0+$/, '');
  return `${whole}${fraction === '' ? '' : `.${fraction}`}%`;
};
