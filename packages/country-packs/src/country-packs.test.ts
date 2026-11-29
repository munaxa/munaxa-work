import { describe, expect, it } from 'vitest';

import {
  CountryPackRegistry,
  UnverifiedCountryPackError,
  countryPacks,
  jordanPack,
  verificationGaps,
  type CountryPack,
} from './index.js';

describe('the Jordan scaffold', () => {
  it('is a scaffold and takes no part in a payroll run', () => {
    expect(jordanPack.status).toBe('scaffold');
    expect(countryPacks.packFor('jo')).toBe(jordanPack);
    expect(countryPacks.appliesTo('JO')).toBe(false);
  });

  it('holds no figure: no source, no golden case, and no digit in any area', () => {
    expect(jordanPack.sources).toEqual([]);
    expect(jordanPack.goldenCases).toEqual([]);
    for (const area of jordanPack.areas) {
      expect(`${area.title} ${area.openQuestion}`).not.toMatch(/\d/);
    }
  });

  it('records the currency facts Work already uses for Jordan', () => {
    expect(jordanPack).toMatchObject({ currencyCode: 'JOD', currencyExponent: 3 });
  });

  it('says exactly what is missing before it could be verified', () => {
    const gaps = verificationGaps(jordanPack);

    expect(gaps).toContain('no primary legal source is cited');
    expect(gaps).toContain('no payroll specialist has signed the pack off');
    expect(gaps).toContain('no golden case for social-security');
  });
});

describe('CountryPackRegistry', () => {
  it('refuses a pack that claims verified without the evidence', () => {
    const claimed: CountryPack = { ...jordanPack, status: 'verified' };

    expect(() => new CountryPackRegistry([claimed])).toThrow(UnverifiedCountryPackError);
  });

  it('accepts a verified pack only with sources, a golden case per area and a sign-off', () => {
    const verified: CountryPack = {
      ...jordanPack,
      status: 'verified',
      areas: [jordanPack.areas[0]!],
      sources: [
        {
          code: 'example',
          title: 'Example source',
          issuer: 'Example issuer',
          reference: 'https://example.invalid/law',
          effectiveFrom: '2026-01-01',
        },
      ],
      goldenCases: [
        { code: 'social-security.case-1', description: 'Example', preparedBy: 'Specialist' },
      ],
      signOff: { by: 'Specialist', on: '2026-12-01' },
    };

    expect(new CountryPackRegistry([verified]).appliesTo('JO')).toBe(true);
  });

  it('knows nothing about a country without a pack', () => {
    expect(countryPacks.packFor('SA')).toBeUndefined();
    expect(countryPacks.appliesTo('SA')).toBe(false);
  });
});
