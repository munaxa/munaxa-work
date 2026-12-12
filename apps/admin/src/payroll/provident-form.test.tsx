import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./provident-actions', () => ({
  saveProvidentFund: vi.fn(),
  saveProvidentMember: vi.fn(),
}));
vi.mock('../compensation/setup-actions', () => ({
  ALLOWANCE_TREATMENTS: ['jo.fixed_allowance', 'jo.site_allowance'],
  defineAllowance: vi.fn(),
}));

import { AllowanceForm } from '../compensation/allowance-form';
import { payrollTranslator } from './locale';
import { basisPointsOfPercent, percentOf } from './provident';
import { ProvidentFundSetup, type ProvidentSetupData } from './provident-form';

/** The provident fund and "Add an allowance" on setup (owner, 12 Dec 2026; ADR-0100). */

const en = payrollTranslator('en');
const ar = payrollTranslator('ar');
const html = (node: ReactNode): string => renderToStaticMarkup(<>{node}</>);
const JOB = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

const setup: ProvidentSetupData = {
  fund: {
    terms: [
      {
        fundVersion: 1,
        employeeBasisPoints: 200,
        employerBasisPoints: 500,
        base: 'basic',
        effectiveFrom: '2026-01-01',
      },
    ],
    members: [{ employmentId: JOB, memberVersion: 1, joinedOn: '2026-01-01' }],
  } as unknown as ProvidentSetupData['fund'],
  jobs: [
    { value: JOB, label: 'Rana Haddad' },
    { value: OTHER, label: 'Omar Saleh' },
  ],
  names: new Map([[JOB, 'Rana Haddad']]),
};

describe('the provident fund on Pay setup', () => {
  it('shows the terms in force, the members, and only non-members to add', () => {
    const markup = html(<ProvidentFundSetup t={en} language="en" setup={setup} />);
    expect(markup).toContain('Now: employee 2%, company 5%, of Basic salary.');
    expect(markup).toContain('Rana Haddad');
    expect(markup).toContain(`value="${OTHER}|"`);
    expect(markup).not.toContain(`value="${JOB}|1"`);
  });

  it('speaks Arabic', () => {
    expect(html(<ProvidentFundSetup t={ar} language="ar" setup={setup} />)).toContain(
      'صندوق الادخار',
    );
  });

  it('shows nothing when the fund was not read', () => {
    expect(html(<ProvidentFundSetup t={en} language="en" setup={undefined} />)).toBe('');
  });

  it('turns a percentage into basis points and back', () => {
    expect(basisPointsOfPercent('2')).toBe(200);
    expect(basisPointsOfPercent('7.5')).toBe(750);
    expect(basisPointsOfPercent('101')).toBeUndefined();
    expect(basisPointsOfPercent('abc')).toBeUndefined();
    expect(percentOf(750)).toBe('7.5');
  });
});

describe('Add an allowance', () => {
  const plans = [{ status: 'published', defaultCurrencyCode: 'JOD' }] as never;
  const holder = { tenantId: 't', membershipId: 'm', grants: ['compensation.component.manage'] };

  it('offers the site allowance outside Social Security', () => {
    const markup = html(<AllowanceForm t={en} language="en" plans={plans} profile={holder} />);
    expect(markup).toContain('Taxed, outside Social Security (site allowance)');
    expect(markup).toContain('value="jo.site_allowance"');
  });

  it('is not offered without the right, or before the pay plan exists', () => {
    const reader = { ...holder, grants: ['compensation.read'] };
    expect(html(<AllowanceForm t={en} language="en" plans={plans} profile={reader} />)).toBe('');
    expect(html(<AllowanceForm t={en} language="en" plans={[]} profile={holder} />)).toBe('');
  });
});
