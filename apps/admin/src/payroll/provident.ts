/**
 * The provident fund's figures as a form takes and shows them (ADR-0100): a percentage like "2" or
 * "2.5" is basis points (1% = 100) on the wire, never a float.
 */

/** "2", "2.5", "2.25" or "0" → basis points; `undefined` for anything else or above 100%. */
export const basisPointsOfPercent = (value: string): number | undefined => {
  const trimmed = value.trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(trimmed)) return undefined;
  const [whole = '0', fraction = ''] = trimmed.split('.');
  const points = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return points <= 10_000 ? points : undefined;
};

/** 200 → "2", 250 → "2.5", 225 → "2.25". */
export const percentOf = (basisPoints: number): string => {
  const whole = Math.trunc(basisPoints / 100);
  const fraction = String(basisPoints % 100)
    .padStart(2, '0')
    .replace(/0+$/, '');
  return fraction === '' ? String(whole) : `${String(whole)}.${fraction}`;
};
