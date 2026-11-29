import type { NextConfig } from 'next';

import { BASE_PATH } from './src/shell/base-path';

const config: NextConfig = {
  reactStrictMode: true,
  // Served under a path of the Work host, beside Identity's `/api/auth/*`, because Identity's
  // session cookie is host-only (`__Host-`). See `src/shell/base-path.ts`.
  basePath: BASE_PATH,
  // The design system ships as source-inclusive packages; transpiling them here keeps a single
  // React copy and lets Tailwind see their classes.
  transpilePackages: ['@munaxa/ui', '@munaxa/theme'],
  poweredByHeader: false,
  // Server actions accept a post only from this origin, which is Next's default; restated so it
  // is not widened by accident.
  experimental: { serverActions: { allowedOrigins: [] } },
};

export default config;
