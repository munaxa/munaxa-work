import { describe, expect, it } from 'vitest';
import { uuidV7 } from '@work/kernel';

import type { CountryRuleInput, CountryRulePort } from '../domain/country-rule.js';
import type { StatutoryProfileValidators } from '../domain/statutory-profile.js';
import type { StatutoryProfileView } from '../contracts/views.js';
import { ADMIN, calculated, configured } from './payroll-scenarios.js';
import { ask, attempt, harnessFor, send, tryAsk, type Harness } from './payroll-test-harness.js';
import { PayrollPermissions } from './payroll-permissions.js';

/**
 * An employee's statutory profile: recorded as append-only versions, checked by the country's
 * validator, and captured into the snapshot of the next run so the run explains itself from it.
 */

/** A stand-in for a country pack's parser: `sscCategory` must be a known string. */
const validateJordan: StatutoryProfileValidators[string] = (document) =>
  typeof document === 'object' &&
  document !== null &&
  ['private_sector', 'public_sector_civil'].includes(
    (document as { sscCategory?: unknown }).sscCategory as string,
  )
    ? { ok: true, profile: { ...(document as Record<string, unknown>) } }
    : { ok: false, fields: ['profile.sscCategory'] };

const VALIDATORS: StatutoryProfileValidators = { JO: validateJordan };

const record = (
  harness: Harness,
  employmentId: string,
  profile: unknown,
  expectedVersion?: number,
): ReturnType<typeof attempt> =>
  harness.as(ADMIN, () =>
    attempt(harness, {
      commandName: 'payroll.record-statutory-profile',
      employmentId,
      countryCode: 'JO',
      profile,
      ...(expectedVersion === undefined ? {} : { expectedVersion }),
    }),
  );

const read = (harness: Harness, employmentId: string): Promise<StatutoryProfileView> =>
  harness.as(ADMIN, () =>
    ask<StatutoryProfileView>(harness, {
      queryName: 'payroll.statutory-profile',
      employmentId,
      countryCode: 'JO',
    }),
  );

describe('statutory profile', () => {
  it('records versions one after another and reads the latest', async () => {
    const harness = harnessFor({ statutoryProfiles: VALIDATORS });
    const employmentId = uuidV7();

    const first = await record(harness, employmentId, { sscCategory: 'private_sector' });
    const second = await record(harness, employmentId, { sscCategory: 'public_sector_civil' }, 1);

    expect(first).toEqual({ ok: true, value: { profileVersion: 1 } });
    expect(second).toEqual({ ok: true, value: { profileVersion: 2 } });

    const current = await read(harness, employmentId);

    expect(current.profileVersion).toBe(2);
    expect(current.profile).toEqual({ sscCategory: 'public_sector_civil' });
    expect(current.recordedBy).toBe(ADMIN);
  });

  it('refuses a stale version rather than overwriting somebody else’s change', async () => {
    const harness = harnessFor({ statutoryProfiles: VALIDATORS });
    const employmentId = uuidV7();

    await record(harness, employmentId, { sscCategory: 'private_sector' });
    const stale = await record(harness, employmentId, { sscCategory: 'public_sector_civil' });

    expect(stale.ok).toBe(false);
    expect(JSON.stringify(stale)).toContain('concurrent_modification');
    expect((await read(harness, employmentId)).profileVersion).toBe(1);
  });

  it('names the failing fields, and refuses a country without a validator', async () => {
    const harness = harnessFor({ statutoryProfiles: VALIDATORS });
    const employmentId = uuidV7();

    const malformed = await record(harness, employmentId, { sscCategory: 'astronaut' });
    const unsupported = await harness.as(ADMIN, () =>
      attempt(harness, {
        commandName: 'payroll.record-statutory-profile',
        employmentId,
        countryCode: 'AE',
        profile: {},
      }),
    );

    expect(JSON.stringify(malformed)).toContain('profile.sscCategory');
    expect(JSON.stringify(unsupported)).toContain('countryCode');
  });

  it('answers not found when nothing is recorded', async () => {
    const harness = harnessFor({ statutoryProfiles: VALIDATORS });
    const missing = await harness.as(ADMIN, () =>
      tryAsk(harness, {
        queryName: 'payroll.statutory-profile',
        employmentId: uuidV7(),
        countryCode: 'JO',
      }),
    );

    expect(missing.ok).toBe(false);
    expect(JSON.stringify(missing)).toContain('not_found');
  });

  it('writes with payroll.manage and reads with payroll.read-result', async () => {
    const reader = harnessFor({
      permissions: [PayrollPermissions.read],
      statutoryProfiles: VALIDATORS,
    });
    const employmentId = uuidV7();

    const write = await record(reader, employmentId, { sscCategory: 'private_sector' });
    const view = await reader.as(ADMIN, () =>
      tryAsk(reader, { queryName: 'payroll.statutory-profile', employmentId, countryCode: 'JO' }),
    );

    expect(JSON.stringify(write)).toContain('forbidden');
    expect(JSON.stringify(view)).toContain('forbidden');
  });

  it('captures the recorded version into the run the country pack calculates from', async () => {
    const seen: CountryRuleInput['snapshot'][] = [];
    const watching: CountryRulePort = {
      apply: (input) => {
        seen.push(input.snapshot);
        return undefined;
      },
    };
    const configuration = await configured({
      countryRules: watching,
      statutoryProfiles: VALIDATORS,
    });

    await configuration.harness.as(ADMIN, () =>
      send(configuration.harness, {
        commandName: 'payroll.record-statutory-profile',
        employmentId: configuration.employmentId,
        countryCode: 'JO',
        profile: { sscCategory: 'public_sector_civil' },
      }),
    );
    await calculated(configuration);

    expect(seen.length).toBeGreaterThan(0);
    expect(seen[0]?.statutoryProfiles).toEqual([
      { countryCode: 'JO', profileVersion: 1, profile: { sscCategory: 'public_sector_civil' } },
    ]);
  });
});

describe('statutory profile coverage (owner Home, 13 Dec 2026)', () => {
  it('answers which employments have a profile, ids only', async () => {
    const harness = harnessFor({ statutoryProfiles: VALIDATORS });
    const withOne = uuidV7();
    const without = uuidV7();
    await record(harness, withOne, { sscCategory: 'private_sector' });

    const coverage = await harness.as(ADMIN, () =>
      ask<{ withProfile: readonly string[] }>(harness, {
        queryName: 'payroll.statutory-profile-coverage',
        employmentIds: [withOne, without, withOne],
        countryCode: 'JO',
      }),
    );

    expect(coverage).toEqual({ withProfile: [withOne] });
    expect(JSON.stringify(coverage)).not.toContain('sscCategory');
  });

  it('is refused without the permission to read pay results', async () => {
    const harness = harnessFor({
      statutoryProfiles: VALIDATORS,
      permissions: [PayrollPermissions.read],
    });
    const answer = await harness.as(ADMIN, () =>
      tryAsk(harness, {
        queryName: 'payroll.statutory-profile-coverage',
        employmentIds: [uuidV7()],
        countryCode: 'JO',
      }),
    );

    expect(answer.ok).toBe(false);
  });
});
