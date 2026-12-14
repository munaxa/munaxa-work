// Response headers for every Work Admin page (M-5). Plain JavaScript, for the same reason as
// next.config.mjs beside it: Next loads this at runtime, where no TypeScript compiler exists.
//
// The Content-Security-Policy is the platform's `compatibleCsp()` waypoint (@munaxa/security),
// adjusted for what Next's App Router actually emits:
//
// - `script-src 'self' 'unsafe-inline'`: the App Router streams its payload in inline <script>
//   tags. That is for responses the middleware does not see (static files, API routes): every
//   page gets a stricter policy with a per-request nonce instead, from the middleware
//   (src/shell/content-security.ts, 2026-12-13 audit S-4), which replaces this header. What this
//   policy already forbids is every script from another origin, `eval`, plugins, `<base>`
//   rewriting and framing, which turn a partial injection into account takeover or clickjacking.
// - `'unsafe-eval'` only under `next dev`, whose hot reload needs it. Never in a production build.
// - `connect-src 'self'` plus Munaxa's own map host: the admin talks to the Work API and Identity
//   through its own origin (the load balancer routes /api/v1 and /api/auth). The clock-in areas
//   screen (ADR-0084) reads map styles, fonts, icons and the PMTiles file from maps.munaxa.com,
//   and nothing else. The map's worker is served from this site.
//
// HSTS is sent only by the production build, which is served behind the HTTPS load balancer.

/** Munaxa's own map host (munaxa-platform infra/maps). The same value as src/attendance/site-map.tsx. */
export const MAP_ORIGIN = 'https://maps.munaxa.com';

/** @param {{ production: boolean }} options */
export const contentSecurityPolicy = ({ production }) =>
  [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${production ? '' : " 'unsafe-eval'"}`,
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

/** Off for everything; the admin needs no camera, microphone, location or payment. */
export const PERMISSIONS_POLICY = [
  'accelerometer=()',
  'autoplay=()',
  'camera=()',
  'display-capture=()',
  'encrypted-media=()',
  'fullscreen=(self)',
  'geolocation=()',
  'gyroscope=()',
  'magnetometer=()',
  'microphone=()',
  'midi=()',
  'payment=()',
  'usb=()',
].join(', ');

/**
 * @param {{ production: boolean }} options
 * @returns {{ key: string, value: string }[]}
 */
export const securityHeaders = ({ production }) => [
  { key: 'Content-Security-Policy', value: contentSecurityPolicy({ production }) },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
  { key: 'Permissions-Policy', value: PERMISSIONS_POLICY },
  { key: 'X-XSS-Protection', value: '0' },
  ...(production
    ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }]
    : []),
];
