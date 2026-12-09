import { describe, expect, it } from 'vitest';

import { jordanCountryRules } from './country-rule-port.js';
import { jordanProfileFromDocument, parseJordanProfile } from './profile-document.js';

/**
 * The stored Jordan profile: what the parser accepts, what it refuses by field, and how the pack
 * reads the version captured into a run's snapshot.
 */

const MARRIED_WITH_CHILDREN = {
  residency: 'resident',
  nationality: 'jordanian',
  familyStatusCertificateFiled: true,
  claimsDependantsExemption: true,
  documentedCosts: { taxpayerMinor: '500000', childrenMinor: ['300000', '200000'] },
  ssc: { category: 'private_sector', reportedContributionWageMinor: '1500000' },
};

const input = (
  statutoryProfiles?: readonly unknown[],
): Parameters<ReturnType<typeof jordanCountryRules>['apply']>[0] => ({
  countryCode: 'JO',
  periodStart: '2026-06-01',
  periodEnd: '2026-06-30',
  currencyCode: 'JOD',
  currencyExponent: 3,
  snapshot: {
    employmentId: 'e-1',
    ...(statutoryProfiles === undefined ? {} : { statutoryProfiles: statutoryProfiles as never }),
  },
  earnings: [
    {
      componentCode: 'basic',
      payrollTreatmentCode: 'earning',
      amount: { amountMinor: 1_500_000n, currencyCode: 'JOD', currencyExponent: 3 },
    },
  ],
  deductions: [],
});

const taxOf = (output: ReturnType<ReturnType<typeof jordanCountryRules>['apply']>): bigint =>
  output?.deductions.find((line) => line.code === 'jo-income-tax')?.amount.amountMinor ?? 0n;

describe('Jordan profile document', () => {
  it('accepts a complete profile and stores exactly what it checked', () => {
    const checked = parseJordanProfile(MARRIED_WITH_CHILDREN);

    expect(checked).toEqual({ ok: true, profile: MARRIED_WITH_CHILDREN });
  });

  it('names every field it refuses, including keys it does not know', () => {
    const checked = parseJordanProfile({
      residency: 'tourist',
      nationality: 'jordanian',
      familyStatusCertificateFiled: 'yes',
      claimsDependantsExemption: false,
      dependantsShareBasisPoints: 12_000,
      documentedCosts: { taxpayerMinor: 12.5 },
      ssc: { category: 'astronaut', reportedContributionWageMinor: '-1' },
      spouseName: 'not a field',
    });

    expect(checked.ok).toBe(false);
    expect(checked.ok ? [] : [...checked.fields].sort()).toEqual([
      'profile.dependantsShareBasisPoints',
      'profile.documentedCosts.taxpayerMinor',
      'profile.familyStatusCertificateFiled',
      'profile.residency',
      'profile.spouseName',
      'profile.ssc.category',
      'profile.ssc.reportedContributionWageMinor',
    ]);
  });

  it('refuses a document that is not an object, and one without ssc', () => {
    expect(parseJordanProfile('resident')).toEqual({ ok: false, fields: ['profile'] });
    expect(parseJordanProfile([])).toEqual({ ok: false, fields: ['profile'] });

    const withoutSsc = { ...MARRIED_WITH_CHILDREN, ssc: undefined };
    const checked = parseJordanProfile(JSON.parse(JSON.stringify(withoutSsc)));

    expect(checked.ok ? [] : checked.fields).toEqual(['profile.ssc']);
  });

  it('reads amounts back as fils', () => {
    const profile = jordanProfileFromDocument(MARRIED_WITH_CHILDREN);

    expect(profile?.documentedCosts?.taxpayerMinor).toBe(500_000n);
    expect(profile?.documentedCosts?.childrenMinor).toEqual([300_000n, 200_000n]);
    expect(profile?.ssc.reportedContributionWageMinor).toBe(1_500_000n);
    expect(profile?.documentedCosts).not.toHaveProperty('spouseMinor');
  });
});

describe('Jordan pack with a recorded profile', () => {
  it('withholds less once the dependants exemption is recorded', () => {
    const pack = jordanCountryRules();
    const single = {
      ...MARRIED_WITH_CHILDREN,
      claimsDependantsExemption: false,
      documentedCosts: {},
    };
    const personalOnly = [{ countryCode: 'JO', profileVersion: 1, profile: single }];
    const recorded = [{ countryCode: 'JO', profileVersion: 3, profile: MARRIED_WITH_CHILDREN }];

    expect(taxOf(pack.apply(input(recorded)))).toBeLessThan(taxOf(pack.apply(input(personalOnly))));
  });

  it('blocks an employee with no Jordan profile instead of assuming a resident', () => {
    const pack = jordanCountryRules();
    const elsewhere = [{ countryCode: 'AE', profileVersion: 1, profile: MARRIED_WITH_CHILDREN }];

    for (const output of [pack.apply(input()), pack.apply(input(elsewhere))]) {
      expect(output?.deductions).toEqual([]);
      expect(output?.blockers?.[0]?.code).toBe('jo_statutory_profile_missing');
      expect(output?.blockers?.[0]?.detail?.messageAr).toContain('الضمان الاجتماعي');
    }
  });

  it('blocks when the profile lookup has nothing for the employee', () => {
    const output = jordanCountryRules({ profileFor: () => undefined }).apply(input());
    expect(output?.blockers?.[0]?.code).toBe('jo_statutory_profile_missing');
  });

  it('refuses to calculate from a recorded profile it can no longer read', () => {
    const pack = jordanCountryRules();
    const output = pack.apply(
      input([{ countryCode: 'JO', profileVersion: 2, profile: { residency: 'resident' } }]),
    );

    expect(output?.deductions).toEqual([]);
    expect(output?.blockers?.[0]?.code).toBe('jo_statutory_profile_unreadable');
    expect(output?.blockers?.[0]?.detail?.profileVersion).toBe('2');
  });
});
