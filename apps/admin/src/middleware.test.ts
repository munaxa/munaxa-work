import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';

import { config, middleware, publicOrigin } from './middleware';
import {
  PLATFORM_SESSION_COOKIE,
  REFRESH_ATTEMPT_COOKIE,
  REFRESH_ATTEMPT_SECONDS,
} from './shell/session-continuity';

/**
 * The real Admin middleware, called the way Next calls it: a `NextRequest` in, a `NextResponse` out.
 *
 * Next's adapter parses a redirect's `Location` with `new URL()` and no base, so a relative one
 * throws and the visitor gets a 500. These tests pin an absolute `Location` on the browser's own
 * origin and the attempt marker; the decision table itself is `shell/session-continuity.test.ts`.
 * Under `next start`, `nextUrl` is `localhost:<port>` whatever the browser asked for, so the origin
 * comes from `Host` (tested below the way Next presents it).
 */

const ORIGIN = 'https://work.test.munaxa.com';

const token = (expiresAtMs: number): string => {
  const encode = (value: unknown): string =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'ES256' })}.${encode({ sub: 'subject', exp: Math.floor(expiresAtMs / 1_000) })}.signature`;
};

const visit = (path: string, cookies: Record<string, string> = {}, method = 'GET'): NextRequest => {
  const cookie = Object.entries(cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
  return new NextRequest(`${ORIGIN}${path}`, {
    method,
    headers: cookie === '' ? {} : { cookie },
  });
};

const setCookie = (response: Response, name: string): string | undefined =>
  response.headers.getSetCookie().find((value) => value.startsWith(`${name}=`));

describe('the Admin middleware', () => {
  it('sends a signed-out page visit to the refresh page with an absolute, same-origin Location', () => {
    const response = middleware(visit('/payroll?lang=ar'));

    expect(response.status).toBe(307);
    const location = new URL(response.headers.get('location') ?? '');
    expect(location.origin).toBe(ORIGIN);
    expect(`${location.pathname}${location.search}`).toBe(
      `/session/refresh?returnTo=${encodeURIComponent('/payroll?lang=ar')}`,
    );
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('sets the attempt marker on that redirect, with the portal cookie attributes', () => {
    const marker = setCookie(middleware(visit('/people')), REFRESH_ATTEMPT_COOKIE) ?? '';

    expect(marker).toMatch(new RegExp(`^${REFRESH_ATTEMPT_COOKIE}=1;`));
    expect(marker).toContain(`Max-Age=${REFRESH_ATTEMPT_SECONDS}`);
    expect(marker).toContain('Path=/');
    expect(marker).toContain('Secure');
    expect(marker).toContain('HttpOnly');
    expect(marker.toLowerCase()).toContain('samesite=lax');
  });

  it('lets a visit with a usable access token through untouched', () => {
    const response = middleware(
      visit('/people', { [PLATFORM_SESSION_COOKIE]: token(Date.now() + 10 * 60_000) }),
    );

    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(response.headers.get('location')).toBeNull();
  });

  it('gives each page its own script nonce, to Next and to the browser (audit S-4)', () => {
    const signedIn = { [PLATFORM_SESSION_COOKIE]: token(Date.now() + 10 * 60_000) };
    const first = middleware(visit('/people', signedIn));
    const second = middleware(visit('/people', signedIn));
    const policy = first.headers.get('content-security-policy') ?? '';

    expect(policy).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/]{22}==' 'strict-dynamic'/);
    expect(policy.split('; ').find((one) => one.startsWith('script-src'))).not.toContain(
      'unsafe-inline',
    );
    // Next reads the nonce from the request it forwards; the same policy, not another one.
    expect(first.headers.get('x-middleware-request-content-security-policy')).toBe(policy);
    expect(second.headers.get('content-security-policy')).not.toBe(policy);
  });

  it('clears the marker once a refresh has worked', () => {
    const response = middleware(
      visit('/people', {
        [PLATFORM_SESSION_COOKIE]: token(Date.now() + 10 * 60_000),
        [REFRESH_ATTEMPT_COOKIE]: '1',
      }),
    );

    expect(response.headers.get('x-middleware-next')).toBe('1');
    const cleared = setCookie(response, REFRESH_ATTEMPT_COOKIE) ?? '';
    expect(cleared).toMatch(new RegExp(`^${REFRESH_ATTEMPT_COOKIE}=;`));
    expect(cleared).toContain('Max-Age=0');
    expect(cleared).toContain('Path=/');
    expect(cleared).toContain('Secure');
    expect(cleared).toContain('HttpOnly');
  });

  it('does not bounce again after a refresh was just attempted', () => {
    const response = middleware(visit('/people', { [REFRESH_ATTEMPT_COOKIE]: '1' }));

    expect(response.headers.get('x-middleware-next')).toBe('1');
  });

  it('keeps an off-site return target out of the Location', () => {
    const response = middleware(visit('//evil.example/steal'));
    const location = new URL(response.headers.get('location') ?? '');

    expect(location.origin).toBe(ORIGIN);
    expect(location.searchParams.get('returnTo')?.startsWith('/')).toBe(true);
    expect(location.searchParams.get('returnTo')?.startsWith('//')).toBe(false);
  });

  it('never redirects a form post', () => {
    expect(middleware(visit('/session/tenant', {}, 'POST')).headers.get('x-middleware-next')).toBe(
      '1',
    );
  });

  // Under `next start` the request URL is always localhost; the browser's host is in `Host`.
  const behindLoadBalancer = (path: string, host: string): NextRequest =>
    new NextRequest(`https://localhost:3001${path}`, { headers: { host } });

  it('redirects to the public host, not to the localhost Next runs on', () => {
    const location = middleware(behindLoadBalancer('/people', 'work.test.munaxa.com')).headers.get(
      'location',
    );

    expect(location).toBe(
      `https://work.test.munaxa.com/session/refresh?returnTo=${encodeURIComponent('/people')}`,
    );
  });

  it('keeps the scheme Next derived and a port in Host', () => {
    expect(publicOrigin(behindLoadBalancer('/', 'work.test.munaxa.com:8443'))).toBe(
      'https://work.test.munaxa.com:8443',
    );
    expect(
      publicOrigin(new NextRequest('http://localhost:3001/', { headers: { host: 'a.b' } })),
    ).toBe('http://a.b');
  });

  it('falls back to the request URL when Host is missing or malformed', () => {
    for (const host of ['evil.example/x', 'user@evil.example', 'a b', '', 'evil.example:99999']) {
      expect(publicOrigin(behindLoadBalancer('/', host))).toBe('https://localhost:3001');
    }
    expect(publicOrigin(new NextRequest('https://localhost:3001/'))).toBe('https://localhost:3001');
  });

  it('applies to pages only', () => {
    expect(config.matcher).toEqual([
      '/((?!_next/static|_next/image|favicon.ico|api/|app/|\\.well-known/).*)',
    ]);
  });
});
