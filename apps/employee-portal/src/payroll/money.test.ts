import { describe, expect, it } from 'vitest';

import { fromMinor, percentOf } from './money';

describe('payslip money', () => {
  it.each([
    ['1000000', 3, '1000.000'],
    ['7', 3, '0.007'],
    ['-1250', 3, '-1.250'],
    ['12345678901234567890', 3, '12345678901234567.890'],
    ['500', 0, '500'],
  ])('shows %s minor units at exponent %d as %s', (minor, exponent, shown) => {
    expect(fromMinor(minor, exponent)).toBe(shown);
  });

  it('refuses what is not a whole number of minor units', () => {
    expect(fromMinor('1.5', 3)).toBeUndefined();
    expect(fromMinor('', 3)).toBeUndefined();
  });

  it('shows basis points as a percentage', () => {
    expect(percentOf(750)).toBe('7.5');
    expect(percentOf(1425)).toBe('14.25');
  });
});
