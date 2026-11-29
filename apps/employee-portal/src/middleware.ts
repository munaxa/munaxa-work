import { NextResponse, type NextRequest } from 'next/server';

import {
  PLATFORM_SESSION_COOKIE,
  PORTAL_COOKIE,
  REFRESH_ATTEMPT_COOKIE,
  REFRESH_ATTEMPT_SECONDS,
  sessionDecision,
} from './shell/session';

const HOST_HEADER = /^[a-z0-9-]+(?:\.[a-z0-9-]+)*(?::\d{1,5})?$/;

/** The origin the browser used, so a redirect behind the load balancer is not to localhost. */
const publicOrigin = (request: NextRequest): string => {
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
    const passing = NextResponse.next();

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
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
