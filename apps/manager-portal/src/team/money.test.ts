import { describe, expect, it } from 'vitest';

import { moneyText } from './money';

describe('moneyText', () => {
  it('groups thousands and keeps every fils', () => {
    expect(moneyText('900.000', 'JOD')).toBe('900.000 JOD');
    expect(moneyText('1313.500', 'JOD')).toBe('1,313.500 JOD');
    expect(moneyText('-1234567.25', 'USD')).toBe('-1,234,567.25 USD');
  });

  it('shows a dash for no amount and an odd amount as it came', () => {
    expect(moneyText(undefined, 'JOD')).toBe('—');
    expect(moneyText('12,5', undefined)).toBe('12,5');
  });
});
