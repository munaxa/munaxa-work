import { NextResponse, type NextRequest } from 'next/server';

import { androidAppLinkConfig, openInAppAddress, signedInPage } from '../../../mobile/app-links';

/**
 * The mobile app's sign-in return link (`/app/signed-in`). Normally Android hands it straight to
 * the app and this never runs; when a browser shows it instead, this page offers one button that
 * opens the app with the same answer.
 *
 * The address carries a one-time authorization code that is useless without the app's PKCE
 * verifier, but it is still kept out of caches, referrers and indexes. Nothing is logged here.
 */
export const GET = (request: NextRequest): NextResponse => {
  const config = androidAppLinkConfig(process.env);
  const host = request.nextUrl.host;
  const open =
    config === undefined
      ? undefined
      : openInAppAddress(host, request.nextUrl.searchParams, config.packageName);
  return new NextResponse(signedInPage(open), {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
      'x-robots-tag': 'noindex',
    },
  });
};

export const dynamic = 'force-dynamic';
