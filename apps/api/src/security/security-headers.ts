import type { INestApplication } from '@nestjs/common';
import type { Environment } from '@work/config';
import type { NextFunction, Request, Response } from 'express';

/**
 * Response headers for a JSON API (M-5).
 *
 * The values are `@munaxa/security`'s `apiSecurityHeaders()`, written out here because this
 * repository cannot add that package to its lockfile without the GitHub Packages registry. They
 * are the same policy, and `security-headers.spec.ts` pins them so a drift is a failing test.
 *
 * An API serves no markup, so its Content-Security-Policy can be the most restrictive one there
 * is: nothing may load, nothing may frame it, and no `<base>` may be injected. Caching is off,
 * because an authenticated JSON answer kept by a shared cache is a data leak with no attacker.
 */
export const API_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'cross-origin-resource-policy': 'same-origin',
  'cross-origin-opener-policy': 'same-origin',
  'cache-control': 'no-store',
  // The legacy XSS auditor has its own bypasses; `0` switches it off, as every current guide says.
  'x-xss-protection': '0',
};

/**
 * The OpenAPI page is the one route that serves markup: Swagger UI's own script, styles and logo.
 * It gets a page policy that still forbids framing, plugins, `<base>` and foreign scripts.
 */
export const DOCUMENTATION_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; " +
  "base-uri 'none'; frame-ancestors 'none'; form-action 'self'";

/** One year, with subdomains. Not `preload`: that is effectively irreversible for the domain. */
export const HSTS = 'max-age=31536000; includeSubDomains';

export const securityHeadersMiddleware = (environment: Environment) => {
  const documentation = `/${environment.API_PREFIX}/docs`;
  const production = environment.NODE_ENV === 'production';

  return (request: Request, response: Response, next: NextFunction): void => {
    for (const [name, value] of Object.entries(API_SECURITY_HEADERS)) {
      response.setHeader(name, value);
    }
    if (request.path === documentation || request.path.startsWith(`${documentation}/`)) {
      response.setHeader('content-security-policy', DOCUMENTATION_CSP);
    }
    // Only where TLS is guaranteed: production is served behind an HTTPS load balancer, and a
    // developer's http://localhost must never be told to insist on HTTPS for a year.
    if (production) response.setHeader('strict-transport-security', HSTS);
    next();
  };
};

/**
 * Applies the headers and removes `X-Powered-By: Express`, which tells a scanner which exploit
 * list to start from and tells a customer nothing.
 *
 * Registered with `application.use` before Nest initializes, so it runs ahead of every route,
 * every module middleware and every error: a 401, a 404 and a 500 carry the headers too.
 */
export const applySecurityHeaders = (
  application: INestApplication,
  environment: Environment,
): void => {
  const http = application.getHttpAdapter().getInstance() as {
    disable?: (setting: string) => void;
  };
  http.disable?.('x-powered-by');
  application.use(securityHeadersMiddleware(environment));
};
