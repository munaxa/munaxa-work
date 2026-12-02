import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./actions', () => ({
  calculatePayroll: vi.fn(),
  approvePayrollRun: vi.fn(),
  finalizePayrollRun: vi.fn(),
  reversePayrollRun: vi.fn(),
  defineDeduction: vi.fn(),
}));

import { DeductionForm, RunActions, RunPayrollSection, exponentOf } from './controls';
import { payrollTranslator } from './locale';
import { aGroup, aPeriod, aRun } from './payroll.fixture';
import type { SessionProfile } from '../shell/session-profile';

const en = payrollTranslator('en');
const html = (node: ReactNode): string => renderToStaticMarkup(<>{node}</>);
const holding = (...grants: string[]): SessionProfile => ({
  tenantId: 't',
  membershipId: 'm',
  grants,
});

/**
 * F26 (walkthrough 2 Dec): nobody could calculate, approve or finalize a payroll from the app. The
 * buttons are offered by permission and by the run's state; Payroll still decides.
 */
describe('the payroll controls', () => {
  it('offers Calculate on an open period only to somebody who may calculate', () => {
    const periods = { items: [aPeriod()], total: 1 };

    expect(
      html(
        <RunPayrollSection
          t={en}
          language="en"
          periods={periods}
          profile={holding('payroll.calculate')}
        />,
      ),
    ).toContain(en('admin.payrollRun.calculate'));
    expect(
      html(
        <RunPayrollSection
          t={en}
          language="en"
          periods={periods}
          profile={holding('payroll.read')}
        />,
      ),
    ).toBe('');
  });

  it('offers Approve to the approver and not to the preparer', () => {
    const run = aRun();
    const approver = html(
      <RunActions
        t={en}
        language="en"
        run={run}
        exceptions={[]}
        profile={holding('payroll.approve')}
      />,
    );
    const preparer = html(
      <RunActions
        t={en}
        language="en"
        run={run}
        exceptions={[]}
        profile={holding('payroll.calculate')}
      />,
    );

    expect(approver).toContain(en('admin.payrollRun.approve'));
    expect(preparer).not.toContain(en('admin.payrollRun.approve'));
    expect(preparer).toContain(en('admin.payrollRun.recalculate'));
  });

  it('offers nothing but reversal on a finalized run', () => {
    const run = { ...aRun(), status: 'finalized', approvedAt: new Date('2026-07-27T11:00:00Z') };
    const markup = html(
      <RunActions
        t={en}
        language="en"
        run={run}
        exceptions={[]}
        profile={holding(
          'payroll.calculate',
          'payroll.approve',
          'payroll.finalize',
          'payroll.reverse',
        )}
      />,
    );

    expect(markup).toContain(en('admin.payrollRun.reverse'));
    expect(markup).not.toContain(`>${en('admin.payrollRun.approve')}<`);
    expect(markup).not.toContain(en('admin.payrollRun.recalculate'));
  });

  it('shows the deduction form only to somebody who manages payroll, in the group’s currency', () => {
    const group = { ...aGroup(), permittedCurrencies: ['JOD'] };

    expect(
      html(
        <DeductionForm t={en} language="en" group={group} profile={holding('payroll.manage')} />,
      ),
    ).toContain('name="currencyExponent" value="3"');
    expect(
      html(<DeductionForm t={en} language="en" group={group} profile={holding('payroll.read')} />),
    ).toBe('');
    expect(exponentOf('USD')).toBe(2);
  });
});
