// Plain JavaScript with a JSDoc type, not `next.config.ts`, for the reason given in
// apps/admin/next.config.mjs: Next reads its config at runtime, where the production image has
// no TypeScript compiler.

import { securityHeaders } from './security-headers.mjs';

// Served under a path of the Work host, beside Identity's `/api/auth/*`, because Identity's
// session cookie is host-only (`__Host-`). Must equal BASE_PATH in `src/shell/base-path.ts`.
const BASE_PATH = '/team';

/** @type {import('next').NextConfig} */
const config = {
  reactStrictMode: true,
  basePath: BASE_PATH,
  // The design system ships as source-inclusive packages; transpiling them here keeps a single
  // React copy and lets Tailwind see their classes.
  transpilePackages: ['@munaxa/ui', '@munaxa/theme'],
  poweredByHeader: false,
  // Server actions accept a post only from this origin, which is Next's default; restated so it
  // is not widened by accident.
  experimental: { serverActions: { allowedOrigins: [] } },
  // Every route, page and static file (M-5). Next sets NODE_ENV: production under build and start.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders({ production: process.env.NODE_ENV === 'production' }),
      },
    ];
  },
};

export default config;
