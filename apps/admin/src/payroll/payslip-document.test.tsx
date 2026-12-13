import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { PayslipDocumentView } from '@work/payroll';

import { payrollTranslator } from './locale';
import { PayslipDocument } from './payslip-document';

const money = (amount: string) => ({ amount, currencyCode: 'JOD' });
const line = (lineId: string, code: string, amount: string) => ({
  lineId,
  code,
  amount: money(amount),
});

/** The accountant's payslip of 12 Dec 2026, with only the fields the document reads. */
const document = {
  payslip: {
    payrollResultId: 'result-1',
    periodCode: '2026-11',
    paymentDate: '2026-11-30',
    currencyCode: 'JOD',
    gross: money('2071.000'),
    totalDeductions: money('240.519'),
    net: money('1830.481'),
    earnings: [line('e1', 'salary', '1871.000'), line('e2', 'site', '200.000')],
    deductions: [
      line('d1', 'other', '14.813'),
      line('d2', 'provident-fund', '37.420'),
      line('d3', 'jo-income-tax', '36.267'),
      line('d4', 'jo-ssc-employee', '152.019'),
    ],
  },
  header: { employmentNumber: 'EMP-2021-000004', employeeName: { en: 'Sara Haddad' } },
  lineNames: { site: { en: 'Site allowance' }, other: { en: 'Other deductions' } },
  hasLogo: false,
} as unknown as PayslipDocumentView;

const render = (): string =>
  renderToStaticMarkup(
    <PayslipDocument
      document={document}
      logoSrc="/logo"
      t={payrollTranslator('en')}
      language="en"
    />,
  );

describe('PayslipDocument', () => {
  it('shows total income, total deductions and net salary at the top', () => {
    const html = render();
    const summary = html.indexOf('2071.000 JOD');
    expect(summary).toBeGreaterThan(-1);
    expect(html.indexOf('-240.519 JOD')).toBeGreaterThan(summary);
    expect(html.indexOf('1830.481 JOD')).toBeLessThan(html.indexOf('Sara Haddad'));
  });

  it('lists social security, income tax, provident fund, then other deductions', () => {
    const html = render();
    const at = (label: string): number => html.indexOf(label);
    expect(at('Social security deduction')).toBeLessThan(at('Income tax'));
    expect(at('Income tax')).toBeLessThan(at('Provident fund'));
    expect(at('Provident fund')).toBeLessThan(at('Other deductions'));
    expect(html).toContain('-152.019');
  });

  it('keeps every detail and ends with the employee code and month', () => {
    const html = render();
    expect(html).toContain('Site allowance');
    expect(html).toContain('Transferred to the bank account on \u20662026-11-30\u2069');
    expect(html).toContain('EMP-2021-000004 · 2026-11');
  });
});
