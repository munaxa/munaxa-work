import { describe, expect, it } from 'vitest';

import { monthText, moneyText } from './money';

describe('loan amounts', () => {
  it('reads minor units exactly', () => {
    expect(moneyText({ amountMinor: '1500250', currencyCode: 'JOD', currencyExponent: 3 })).toBe(
      '1,500.250 JOD',
    );
    expect(moneyText({ amountMinor: '5', currencyCode: 'JOD', currencyExponent: 3 })).toBe(
      '0.005 JOD',
    );
    expect(moneyText({ amountMinor: '1200', currencyCode: 'JPY', currencyExponent: 0 })).toBe(
      '1,200 JPY',
    );
  });

  it('names a month', () => {
    expect(monthText('2027-01', 'en')).toBe('January 2027');
  });
});
