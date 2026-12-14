import { NextResponse, type NextRequest } from 'next/server';
import { loadPortalProcessEnvironment } from '@work/config';

import {
  PLATFORM_SESSION_COOKIE,
  PORTAL_COOKIE,
  REFRESH_ATTEMPT_COOKIE,
  REFRESH_ATTEMPT_SECONDS,
  sessionDecision,
} from './shell/session';
import { freshNonce, pageContentSecurityPolicy } from './shell/content-security';

const HOST_HEADER = /^[a-z0-9-]+(?:\.[a-z0-9-]+)*(?::\d{1,5})?$/;

/**
 * The origin the browser used, so a redirect behind the load balancer is not to localhost.
 *
 * The configured origin, `WORK_PUBLIC_ORIGIN`, wins: behind the load balancer TLS ends before this
 * service, so neither the request's `Host` nor its protocol is its own word (review L5). Without one (local `next dev` and `next start`), the request's `Host`
 * is used, checked against a strict pattern, with the scheme Next derived.
 */
export const publicOrigin = (request: NextRequest): string =>
  loadPortalProcessEnvironment().WORK_PUBLIC_ORIGIN ?? hostOrigin(request);

const hostOrigin = (request: NextRequest): string => {
  const host = request.headers.get('host')?.trim().toLowerCase();

  if (host === undefined || !HOST_HEADER.test(host)) return request.nextUrl.origin;
  try {
    return new URL(`${request.nextUrl.protocol}//${host}`).origin;
  } catch {
    return request.nextUrl.origin;
  }
};

/** Renews an expired session once before a page is rendered. Decides no access. */
export const middleware = (request: NextRequest): NextResponse => {
  const decision = sessionDecision({
    method: request.method,
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
    basePath: request.nextUrl.basePath,
    accessToken: request.cookies.get(PLATFORM_SESSION_COOKIE)?.value,
    attempted: request.cookies.has(REFRESH_ATTEMPT_COOKIE),
    nowMs: Date.now(),
  });

  if (decision.kind === 'pass') {
    // S-4: a nonce per page. Next reads it from the request's policy and puts it on its scripts;
    // the browser gets the same policy, which replaces the configured one for this page.
    const policy = pageContentSecurityPolicy({
      production: process.env.NODE_ENV === 'production',
      nonce: freshNonce(),
    });
    const headers = new Headers(request.headers);
    headers.set('content-security-policy', policy);
    const passing = NextResponse.next({ request: { headers } });

    passing.headers.set('content-security-policy', policy);

    if (decision.clearAttempt === true) {
      passing.cookies.set(REFRESH_ATTEMPT_COOKIE, '', { ...PORTAL_COOKIE, maxAge: 0 });
    }
    return passing;
  }

  const response = NextResponse.redirect(new URL(decision.location, publicOrigin(request)), 307);

  response.headers.set('cache-control', 'no-store');
  response.cookies.set(REFRESH_ATTEMPT_COOKIE, '1', {
    ...PORTAL_COOKIE,
    maxAge: REFRESH_ATTEMPT_SECONDS,
  });
  return response;
};

export const config = {
  // '/' on its own as well: under a base path the catch-all does not match the portal's home page.
  matcher: ['/', '/((?!_next/static|_next/image|favicon.ico).*)'],
};
