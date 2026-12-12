import { describe, expect, it } from 'vitest';

import type { CountryRuleInput, CountryRulePort } from '../domain/country-rule.js';
import { ADMIN, calculated, configured } from './payroll-scenarios.js';
import { attempt } from './payroll-test-harness.js';

/**
 * "We pay a 13th salary or more" (owner, 12 Dec 2026; ADR-0100): the pay group says how many extra
 * monthly salaries the company pays a year, and the country pack is told when it calculates.
 */

const seen: CountryRuleInput[] = [];
const watching: CountryRulePort = {
  apply: (input) => {
    seen.push(input);
    return undefined;
  },
};

describe('extra salaries a year on the pay group', () => {
  it('reaches the country pack once HR sets it', async () => {
    seen.length = 0;
    const configuration = await configured({ countryRules: watching, countryCode: 'JO' });
    const amended = await configuration.harness.as(ADMIN, () =>
      attempt(configuration.harness, {
        commandName: 'payroll.amend-group',
        payrollGroupId: configuration.payrollGroupId,
        expectedVersion: 1,
        extraSalariesPerYear: 1,
      }),
    );
    expect(amended.ok).toBe(true);

    await calculated(configuration);
    expect(seen.at(-1)?.extraSalariesPerYear).toBe(1);
  });

  it('refuses more than twelve, or a fraction', async () => {
    const configuration = await configured();
    for (const extraSalariesPerYear of [13, 1.5, -1]) {
      const refused = await configuration.harness.as(ADMIN, () =>
        attempt(configuration.harness, {
          commandName: 'payroll.amend-group',
          payrollGroupId: configuration.payrollGroupId,
          expectedVersion: 1,
          extraSalariesPerYear,
        }),
      );
      expect(JSON.stringify(refused)).toContain('extra_salaries_invalid');
    }
  });
});
