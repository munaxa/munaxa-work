import { NextResponse, type NextRequest } from 'next/server';

import {
  PLATFORM_SESSION_COOKIE,
  PORTAL_COOKIE,
  REFRESH_ATTEMPT_COOKIE,
  REFRESH_ATTEMPT_SECONDS,
  sessionDecision,
} from './shell/session-continuity';
import {
  LANGUAGE_COOKIE,
  LANGUAGE_HEADER,
  LANGUAGE_SOURCE_HEADER,
  PATH_HEADER,
  languageDecision,
} from './shell/language-choice';
import { FLASH_COOKIE, FLASH_PARAMETER } from './shell/form-result-names';
import { freshNonce, pageContentSecurityPolicy } from './shell/content-security';

/** `host[:port]`: letters, digits, dots and hyphens only, so no userinfo, path or second host. */
const HOST_HEADER = /^[a-z0-9-]+(?:\.[a-z0-9-]+)*(?::\d{1,5})?$/;

/**
 * The origin the browser is on: the request's `Host` with the scheme Next derived (it honours the
 * load balancer's `X-Forwarded-Proto`). A malformed or missing `Host` falls back to `nextUrl`.
 *
 * `Host` is the client's own claim, so a forged one only redirects that client to the host it
 * named, and the answer is `no-store`. In Testing and production the load balancer forwards a
 * request to this service only for the portal's hostname.
 */
export const publicOrigin = (request: NextRequest): string => {
  const host = request.headers.get('host')?.trim().toLowerCase();
  if (host === undefined || !HOST_HEADER.test(host)) return request.nextUrl.origin;
  try {
    // Rejects what the pattern lets through but a URL cannot hold, such as port 99999.
    return new URL(`${request.nextUrl.protocol}//${host}`).origin;
  } catch {
    return request.nextUrl.origin;
  }
};

/**
 * Keeps a session alive across the access token's fifteen-minute life (MW-007).
 *
 * Every page navigation is checked before it renders. When the access cookie has lapsed and no
 * refresh was just attempted, the browser is sent through `/session/refresh`, which renews the
 * cookie at Identity and comes back to the page that was asked for. Everything else passes
 * untouched: this decides nothing about access, which stays the API's on every request.
 */
export const middleware = (request: NextRequest): NextResponse => {
  const decision = sessionDecision({
    method: request.method,
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
    accessToken: request.cookies.get(PLATFORM_SESSION_COOKIE)?.value,
    attempted: request.cookies.has(REFRESH_ATTEMPT_COOKIE),
    nowMs: Date.now(),
  });

  if (decision.kind === 'pass') {
    // M-3: an address that names no language is sent to one naming the remembered language, and
    // the root layout is told which language it is rendering so `<html lang dir>` can match.
    const language = languageDecision({
      method: request.method,
      pathname: request.nextUrl.pathname,
      search: request.nextUrl.search,
      cookie: request.cookies.get(LANGUAGE_COOKIE)?.value,
    });
    if (language.redirectTo !== undefined) {
      const moved = NextResponse.redirect(new URL(language.redirectTo, publicOrigin(request)), 307);
      moved.headers.set('cache-control', 'no-store');
      return moved;
    }
    const headers = new Headers(request.headers);
    headers.set(LANGUAGE_HEADER, language.language);
    headers.set(LANGUAGE_SOURCE_HEADER, language.source);
    headers.set(PATH_HEADER, `${request.nextUrl.pathname}${request.nextUrl.search}`);
    // S-4: a nonce per page. Next reads it from the request's policy and puts it on its scripts;
    // the browser gets the same policy, which replaces the configured one for this page.
    const policy = pageContentSecurityPolicy({
      production: process.env.NODE_ENV === 'production',
      nonce: freshNonce(),
    });
    headers.set('content-security-policy', policy);
    const passing = NextResponse.next({ request: { headers } });
    passing.headers.set('content-security-policy', policy);
    // Cleared with the attributes it was set with: `cookies.delete` sends a bare cookie (no
    // `Secure`, `HttpOnly` or `SameSite`), which a browser may refuse to let replace this one.
    if (decision.clearAttempt === true)
      passing.cookies.set(REFRESH_ATTEMPT_COOKIE, '', { ...PORTAL_COOKIE, maxAge: 0 });
    // A result is shown once, on the page it names. The next page without it drops the cookie, so
    // a setup code in it does not outlive the page that showed it (ADR-0083, review L-3).
    if (request.cookies.has(FLASH_COOKIE) && !request.nextUrl.searchParams.has(FLASH_PARAMETER)) {
      passing.cookies.set(FLASH_COOKIE, '', { ...PORTAL_COOKIE, maxAge: 0 });
    }
    return passing;
  }

  // An absolute URL: Next's middleware adapter parses `Location` with `new URL()` and no base,
  // so a relative one throws and every lapsed visit becomes a 500. Absolute on the *public* origin,
  // though, not on `request.nextUrl`: under `next start` that is `http(s)://localhost:<port>`
  // whatever the browser asked for, and Next sends it as is. Behind the load balancer that sent
  // every signed-out visit to `https://localhost:3001/session/refresh` (found by the built-app
  // check, Wave 2 R-2). `decision.location` is always a path of this portal (`safeReturnTo`).
  const response = NextResponse.redirect(new URL(decision.location, publicOrigin(request)), 307);
  response.headers.set('cache-control', 'no-store');
  response.cookies.set(REFRESH_ATTEMPT_COOKIE, '1', {
    ...PORTAL_COOKIE,
    maxAge: REFRESH_ATTEMPT_SECONDS,
  });
  return response;
};

export const config = {
  // Pages only. Assets and the framework's own routes never carry a decision worth making.
  // `app/` and `.well-known/` answer the mobile app's sign-in return and App Link check, which
  // must never be sent through a session refresh or a language redirect.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api/|app/|\\.well-known/).*)'],
};
