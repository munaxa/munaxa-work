import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import payrollProfilePage from '../app/employment/[employmentId]/payroll-profile/page';
import { translator } from '../shell/locale';

import { dinarsOf, filsOf, profileFromForm } from './statutory-form-data';

/**
 * The Jordan statutory profile screen (munaxa-work#74): dinars typed become fils exactly, the form
 * becomes the document Payroll validates, and the page says when the default still applies.
 */

const BASE = 'http://127.0.0.1:3000/api/v1';
const EMPLOYMENT = '0190a000-0000-7000-8000-00000000e001';
const en = translator('en');
const unescaped = (markup: string): string => markup.replaceAll('&#x27;', "'");
const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const form = (fields: Readonly<Record<string, string>>): FormData => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

describe('amounts in dinars', () => {
  it.each([
    ['1500', '1500000'],
    ['1,500.250', '1500250'],
    ['0.5', '500'],
    ['٢٥٠', '250000'],
    ['0', '0'],
  ])('%s dinars is %s fils', (typed, fils) => {
    expect(filsOf(typed)).toBe(fils);
  });

  it.each(['1.2345', '-5', 'abc', '1e3'])('%s is not an amount', (typed) => {
    expect(filsOf(typed)).toBeNull();
  });

  it('reads fils back as dinars with three decimals', () => {
    expect(dinarsOf('1500250')).toBe('1500.250');
    expect(dinarsOf('500')).toBe('0.500');
  });
});

describe('the form as a profile document', () => {
  it('keeps only what was filled in, with amounts in fils', () => {
    const read = profileFromForm(
      form({
        residency: 'non_resident',
        nationality: 'jordanian',
        claimsDependantsExemption: 'on',
        dependantsSharePercent: '50',
        dependantsResideInJordan: 'on',
        child1: '300',
        sscCategory: 'small_new_firm_under_28',
        sscWageRows: '3',
        sscWageYear1: '2025',
        sscWage1: '600',
        sscWageYear2: '2026',
        sscWage2: '650',
        carUseSscAmount: '40',
        insuredBefore20100501: 'on',
      }),
    );

    expect(read).toEqual({
      ok: true,
      profile: {
        residency: 'non_resident',
        nationality: 'jordanian',
        familyStatusCertificateFiled: false,
        claimsDependantsExemption: true,
        dependantsShareBasisPoints: 5000,
        dependantsResideInJordan: true,
        documentedCosts: { childrenMinor: ['300000'] },
        fullyExemptDisability: false,
        ssc: {
          category: 'small_new_firm_under_28',
          hazardousOccupation: false,
          contributionWages: [
            { year: 2026, wageMinor: '650000' },
            { year: 2025, wageMinor: '600000' },
          ],
          carUseSscAmountMinor: '40000',
          insuredBefore20100501: true,
          grandfathered2009Ceiling: false,
        },
      },
    });
  });

  it.each([
    ['dependantsSharePercent', '120'],
    ['certifiedDisabilityPersons', '2.5'],
    ['spouse', 'lots'],
    ['carUseSscAmount', 'some'],
  ])('names the field %s when it is not valid', (field, value) => {
    expect(profileFromForm(form({ residency: 'resident', [field]: value }))).toEqual({
      ok: false,
      field,
    });
  });

  it.each([
    ['sscWageYear', { sscWageYear1: '26', sscWage1: '650' }],
    ['sscWage', { sscWageYear1: '2026' }],
    [
      'sscWageDuplicate',
      { sscWageYear1: '2026', sscWage1: '1', sscWageYear2: '2026', sscWage2: '2' },
    ],
  ])('refuses a Social Security wage row: %s', (field, rows) => {
    expect(profileFromForm(form({ residency: 'resident', sscWageRows: '2', ...rows }))).toEqual({
      ok: false,
      field,
    });
  });
});

const serve = (grants: readonly string[], profile: Response): void => {
  vi.stubGlobal('fetch', (input: string) => {
    const path = input.slice(BASE.length).split('?')[0] ?? '';
    if (path === '/session/me')
      return Promise.resolve(json({ tenantId: 't', membershipId: 'm', grants }));
    if (path === `/payroll/employments/${EMPLOYMENT}/statutory-profiles/JO`)
      return Promise.resolve(profile.clone());
    if (path === `/employments/${EMPLOYMENT}`)
      return Promise.resolve(
        json({
          employment: {
            employmentId: EMPLOYMENT,
            employmentNumber: 'EMP-1',
            personId: 'p',
            personName: { en: 'Sara Haddad', ar: 'سارة حداد' },
            status: 'active',
            asOf: '2026-11-30T00:00:00.000Z',
          },
        }),
      );
    return Promise.resolve(new Response('', { status: 404 }));
  });
};

const render = async (): Promise<string> =>
  unescaped(
    renderToStaticMarkup(
      (await payrollProfilePage({
        params: Promise.resolve({ employmentId: EMPLOYMENT }),
        searchParams: Promise.resolve({}),
      })) as ReactNode,
    ),
  );

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the payroll profile page', () => {
  it('says the default applies when nothing is recorded, and offers the form', async () => {
    serve(['payroll.manage', 'payroll.read-result'], new Response('', { status: 404 }));

    const markup = await render();

    expect(markup).toContain('Sara Haddad');
    expect(markup).toContain(en('admin.statutory.defaultApplies'));
    expect(markup).toContain(en('admin.statutory.save'));
    expect(markup).not.toContain('name="expectedVersion"');
  });

  it('shows the recorded version and sends it back with the next save', async () => {
    serve(
      ['payroll.manage', 'payroll.read-result'],
      json({
        employmentId: EMPLOYMENT,
        countryCode: 'JO',
        profileVersion: 3,
        recordedAt: '2026-11-30T08:00:00.000Z',
        recordedBy: 'user:x',
        profile: {
          residency: 'resident',
          nationality: 'non_jordanian',
          familyStatusCertificateFiled: true,
          claimsDependantsExemption: false,
          documentedCosts: { spouseMinor: '1200500' },
          ssc: { category: 'public_sector_civil' },
        },
      }),
    );

    const markup = await render();

    expect(markup).toContain('name="expectedVersion" value="3"');
    expect(markup).toContain('value="1200.500"');
    expect(markup).toMatch(/<option value="public_sector_civil" selected="">/);
  });

  it("offers the old undated Social Security wage as this year's row", async () => {
    serve(
      ['payroll.manage', 'payroll.read-result'],
      json({
        employmentId: EMPLOYMENT,
        countryCode: 'JO',
        profileVersion: 2,
        recordedAt: '2026-11-30T08:00:00.000Z',
        recordedBy: 'user:x',
        profile: {
          residency: 'resident',
          nationality: 'jordanian',
          familyStatusCertificateFiled: false,
          claimsDependantsExemption: false,
          documentedCosts: {},
          ssc: { category: 'private_sector', reportedContributionWageMinor: '650000' },
        },
      }),
    );

    const markup = await render();

    expect(markup).toMatch(
      /name="sscWageYear1"[^>]*value="2026"|value="2026"[^>]*name="sscWageYear1"/,
    );
    expect(markup).toContain('value="650.000"');
  });

  it('is read-only without payroll.manage', async () => {
    serve(['payroll.read-result'], new Response('', { status: 404 }));

    const markup = await render();

    expect(markup).toContain(en('admin.form.readOnly'));
    expect(markup).not.toContain(en('admin.statutory.save'));
  });

  it('asks for two-step verification when the session lacks it', async () => {
    serve(['payroll.manage'], json({ status: 403, code: 'work.mfa_required' }, 403));

    const markup = await render();

    expect(markup).not.toContain(en('admin.statutory.save'));
    expect(markup).toContain(en('admin.access.mfaRequired.action'));
  });
});
