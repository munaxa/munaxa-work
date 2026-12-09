// Plain JavaScript with a JSDoc type, not `next.config.ts`.
//
// Next reads its config at *runtime*, not only at build, and it compiles a TypeScript config with
// the TypeScript compiler — which a production install has quite rightly removed. The result is a
// browser-facing service that starts, fails to load its own config, and exits, with an error
// suggesting you `yarn add typescript`. Shipping a compiler into the runtime image to satisfy a
// config file is the wrong way round; the type annotation below gives the same editor checking
// without the dependency.

import { securityHeaders } from './security-headers.mjs';

/** @type {import('next').NextConfig} */
const config = {
  reactStrictMode: true,
  // The design system ships as source-inclusive packages; transpiling them here keeps a single
  // React copy and lets Tailwind see their classes.
  transpilePackages: ['@munaxa/ui', '@munaxa/theme'],
  poweredByHeader: false,
  // A profile picture is at most 1 MB (People refuses more, 3 Dec 2026); a company or employee
  // document at most 10 MB (9 Dec 2026). The form around it needs a little room over that.
  experimental: { serverActions: { bodySizeLimit: '11mb' } },
  // The mobile app's App Link statement lives at a fixed address Android asks for; the route that
  // answers it is an ordinary one (src/app/app/assetlinks).
  async rewrites() {
    return [{ source: '/.well-known/assetlinks.json', destination: '/app/assetlinks' }];
  },
  // Every route, every page and every static file (M-5). `NODE_ENV` is read here because Next
  // itself sets it: `production` under `next build` and `next start`, `development` under `next dev`.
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
