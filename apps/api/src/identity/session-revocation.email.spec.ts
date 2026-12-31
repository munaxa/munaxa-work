import { describe, expect, it } from 'vitest';

import { IdentitySessionStatus } from './session-revocation.js';

/**
 * The checked address on Identity's session answer (walkthrough C-1): carried only when Identity
 * said it is checked, and only when it looks like an address. Invitation acceptance matches it.
 */

const T0 = 1_800_000_000_000;
const CLAIMS = { sub: 'acct-omar', tid: 'org-nour', sid: 'sess-1', exp: T0 / 1_000 + 900 };
const TOKEN = 'header.payload.signature-of-a-real-looking-token';

const statusAnswering = (extra: Record<string, unknown>, now: () => number) =>
  new IdentitySessionStatus({
    url: 'https://id.example.test/api/auth/introspect',
    cacheMs: 5_000,
    timeoutMs: 2_000,
    now,
    fetch: () => Promise.resolve(Response.json({ active: true, ...CLAIMS, ...extra })),
  });

describe('the checked address', () => {
  it('is carried, normalised, only when Identity says it is checked, and survives the cache', async () => {
    let now = T0;
    const status = statusAnswering({ email: 'Omar@Nour.example', email_verified: true }, () => now);
    expect(await status.inspect(TOKEN, CLAIMS)).toEqual({
      active: true,
      email: 'omar@nour.example',
    });
    now += 1_000;
    expect(await status.inspect(TOKEN, CLAIMS)).toEqual({
      active: true,
      email: 'omar@nour.example',
    });
  });

  it.each([
    { email: 'omar@nour.example', email_verified: false },
    { email: 'omar@nour.example' },
    { email: 'not an address', email_verified: true },
    { email: 42, email_verified: true },
    { email: `${'a'.repeat(250)}@x.example`, email_verified: true },
  ])('is dropped for %o', async (extra) => {
    const status = statusAnswering(extra, () => T0);
    expect(await status.inspect(TOKEN, CLAIMS)).toEqual({ active: true });
  });
});

describe('the organisation count (owner, 31 Dec 2026: "Switch organisation" only when useful)', () => {
  it('is carried and survives the cache', async () => {
    let now = T0;
    const status = statusAnswering({ organisations: 2 }, () => now);
    expect(await status.inspect(TOKEN, CLAIMS)).toEqual({ active: true, organisations: 2 });
    now += 1_000;
    expect(await status.inspect(TOKEN, CLAIMS)).toEqual({ active: true, organisations: 2 });
  });

  it.each([{ organisations: -1 }, { organisations: 1.5 }, { organisations: '2' }])(
    'is dropped for %o',
    async (extra) => {
      const status = statusAnswering(extra, () => T0);
      expect(await status.inspect(TOKEN, CLAIMS)).toEqual({ active: true });
    },
  );
});
