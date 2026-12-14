import { loadPortalProcessEnvironment } from '@work/config';

/**
 * The Content-Security-Policy of every page, with a fresh nonce (2026-12-13 security audit, S-4).
 *
 * security-headers.mjs gives every response a policy whose `script-src` allows `'unsafe-inline'`,
 * because the App Router writes its payload in inline scripts. For pages the middleware now sends
 * this policy instead (it replaces the configured header): the same directives, but scripts run
 * only when they carry this request's nonce, which Next adds to its own scripts when it finds the
 * nonce in the request's policy. An injected `<script>` has no nonce and does not run.
 * `'strict-dynamic'` lets a script that carries the nonce load the chunks it needs.
 *
 * Known limit (Next 15.5): a "not found" answer is rendered without the nonce, so its scripts do not
 * run; the page still shows, and its links work.
 *
 * Keep the other directives the same as security-headers.mjs (content-security.test.ts checks it).
 */

/** Munaxa's own map host; the same value as security-headers.mjs and src/attendance/site-map.tsx. */
const MAP_ORIGIN = 'https://maps.munaxa.com';

export const scriptSource = (nonce: string, production: boolean): string =>
  `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${production ? '' : " 'unsafe-eval'"}`;

export const pageContentSecurityPolicy = ({
  production,
  nonce,
}: {
  readonly production: boolean;
  readonly nonce: string;
}): string =>
  [
    "default-src 'self'",
    scriptSource(nonce, production),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' ${MAP_ORIGIN}`,
    "frame-src 'none'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "manifest-src 'self'",
    "worker-src 'self' blob:",
    ...(production ? ['upgrade-insecure-requests'] : []),
  ].join('; ');

/** Whether this is a production build (`next build`, `next start`), from the checked environment. */
export const productionBuild = (): boolean =>
  loadPortalProcessEnvironment().NODE_ENV === 'production';

/** A fresh, unguessable nonce for one page: 128 random bits, base64. */
export const freshNonce = (): string => {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
};
