import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./accounts-actions', () => ({ saveAccounts: vi.fn() }));

import { AccountsForm } from './accounts-form';
import { payrollTranslator } from './locale';
import { aGroup } from './payroll.fixture';
import { PayslipReview, reviewCodesOf } from './payslip';
import type { SessionProfile } from '../shell/session-profile';

/** The journal accounts form and the payslip's "to check" list (8 Dec 2026). */

const en = payrollTranslator('en');
const ar = payrollTranslator('ar');
const html = (node: ReactNode): string => renderToStaticMarkup(<>{node}</>);
const holding = (...grants: string[]): SessionProfile => ({
  tenantId: 't',
  membershipId: 'm',
  grants,
});

describe('the journal accounts form', () => {
  it('shows the group’s current codes to somebody who manages payroll', () => {
    const markup = html(
      <AccountsForm t={en} language="en" group={aGroup()} profile={holding('payroll.manage')} />,
    );
    expect(markup).toContain('Accounts for the payroll journal');
    expect(markup).toContain('value="6110"');
    expect(markup).toContain('value="2320"');
    expect(markup).toContain('name="employerCostAccount"');
  });

  it('is not offered to anybody else', () => {
    expect(
      html(
        <AccountsForm t={en} language="en" group={aGroup()} profile={holding('payroll.read')} />,
      ),
    ).toBe('');
  });
});

describe('what a payslip asks to check', () => {
  const line = (warnings: string[]) =>
    ({ detail: { statutory: { warnings } } }) as unknown as Parameters<
      typeof reviewCodesOf
    >[0][number];

  it('lists each warning once, in words, in both languages', () => {
    const deductions = [
      line(['below_minimum_wage', 'ssc_ceiling_provisional']),
      line(['below_minimum_wage']),
    ];
    expect(reviewCodesOf(deductions)).toEqual(['below_minimum_wage', 'ssc_ceiling_provisional']);
    expect(html(<PayslipReview t={en} deductions={deductions} />)).toContain('JOD 290');
    expect(html(<PayslipReview t={ar} deductions={deductions} />)).toContain('290');
  });

  it('shows nothing when there is nothing to check', () => {
    expect(html(<PayslipReview t={en} deductions={[line([])]} />)).toBe('');
  });
});
