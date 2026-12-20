import { describe, expect, it } from 'vitest';

import { mayRedirect, SIGN_IN_GUARD_MS, signInHref } from './go-to-sign-in';

describe('going straight to sign-in when signed out (owner test 20 Dec 2026)', () => {
  it('returns to the same page after sign-in', () => {
    expect(signInHref('/api/auth/login', '/leave', '?tab=days')).toBe(
      '/api/auth/login?returnTo=%2Fleave%3Ftab%3Ddays',
    );
    expect(signInHref('/api/auth/login?product=work', '/', '')).toBe(
      '/api/auth/login?product=work&returnTo=%2F',
    );
  });

  it('goes by itself once a minute at most, so it can never loop', () => {
    const now = 1_000_000;
    expect(mayRedirect(undefined, now)).toBe(true);
    expect(mayRedirect(now - 5_000, now)).toBe(false);
    expect(mayRedirect(now - SIGN_IN_GUARD_MS - 1, now)).toBe(true);
  });
});
