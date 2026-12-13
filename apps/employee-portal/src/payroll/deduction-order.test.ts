import { describe, expect, it } from 'vitest';

import { inPayslipOrder } from './deduction-order';

describe('inPayslipOrder', () => {
  it('puts social security, income tax and the provident fund first, others after in their order', () => {
    const lines = [
      { code: 'other-b' },
      { code: 'provident-fund' },
      { code: 'other-a' },
      { code: 'jo-income-tax' },
      { code: 'jo-ssc-employee' },
    ];
    expect(inPayslipOrder(lines).map((line) => line.code)).toEqual([
      'jo-ssc-employee',
      'jo-income-tax',
      'provident-fund',
      'other-b',
      'other-a',
    ]);
  });

  it('leaves the given lines untouched', () => {
    const lines = [{ code: 'loan' }, { code: 'jo-ssc-employee' }];
    inPayslipOrder(lines);
    expect(lines[0]?.code).toBe('loan');
  });
});
