import { describe, expect, it } from 'vitest';

import { safeReturnTo, sessionDecision, signInLocation } from './session';

/**
 * The portal's only redirects. Each one must lead back into this portal and nowhere else, whatever a
 * `returnTo` parameter says, because a sign-in that bounces to an attacker's page is a phishing kit.
 */

const BASE = '/team';

describe('a return path', () => {
  it.each([
    ['/team/', '/team/'],
    ['/team/?lang=ar', '/team/?lang=ar'],
    ['/team', '/team'],
  ])('keeps %s', (requested, kept) => {
    expect(safeReturnTo(requested, BASE)).toBe(kept);
  });

  it.each([
    undefined,
    '//evil.example/team/',
    'https://evil.example/team/',
    '/api/auth/logout',
    '/me/',
    '/teamster',
    '/team/\\evil',
    '/team/\u0000',
  ])('sends %s home instead', (requested) => {
    expect(safeReturnTo(requested, BASE)).toBe('/team/');
  });
});

describe('the session decision', () => {
  const at = Date.parse('2026-11-29T12:00:00Z');
  const token = (expiresInSeconds: number): string =>
    `x.${btoa(JSON.stringify({ exp: at / 1000 + expiresInSeconds }))}.y`;
  const request = (accessToken: string | undefined, attempted = false) => ({
    method: 'GET',
    pathname: '/',
    search: '?lang=ar',
    basePath: BASE,
    accessToken,
    attempted,
    nowMs: at,
  });

  it('passes a live session', () => {
    expect(sessionDecision(request(token(600)))).toEqual({ kind: 'pass' });
  });

  it('renews an expired one once, and returns to the same page', () => {
    expect(sessionDecision(request(token(-5)))).toEqual({
      kind: 'refresh',
      location: `/team/session/refresh?returnTo=${encodeURIComponent('/team/?lang=ar')}`,
    });
    expect(sessionDecision(request(token(-5), true))).toEqual({ kind: 'pass' });
  });

  it('never renews on a post, which is a server action the API judges itself', () => {
    expect(sessionDecision({ ...request(undefined), method: 'POST' })).toEqual({ kind: 'pass' });
  });

  it('builds a sign-in link that carries the return path encoded', () => {
    expect(signInLocation('https://work.test/sign-in', '/team/?lang=ar')).toBe(
      'https://work.test/sign-in?returnTo=%2Fteam%2F%3Flang%3Dar',
    );
  });
});
