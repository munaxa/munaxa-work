import { describe, expect, it } from 'vitest';

import { exponentOf, minorUnits } from './currency';

/** Security review 2 Dec, M-2: the exponent comes from the currency, and the amount is bounded. */
describe('minor units of a typed amount', () => {
  it('uses the currency’s own exponent', () => {
    expect(minorUnits('12.5', 'JOD')).toBe('12500');
    expect(minorUnits('12.5', 'USD')).toBe('1250');
    expect(exponentOf('KWD')).toBe(3);
  });

  it('refuses more decimals than the currency has', () => {
    expect(minorUnits('1.005', 'USD')).toBeUndefined();
  });

  it('refuses anything that is not a plain bounded amount, without doing the arithmetic', () => {
    expect(minorUnits('-1', 'JOD')).toBeUndefined();
    expect(minorUnits('1e9', 'JOD')).toBeUndefined();
    expect(minorUnits('9'.repeat(13), 'JOD')).toBeUndefined();
    expect(minorUnits('9'.repeat(12), 'JOD')).toBe(`${'9'.repeat(12)}000`);
  });
});
