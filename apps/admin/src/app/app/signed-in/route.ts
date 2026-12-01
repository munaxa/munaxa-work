import { loadPortalProcessEnvironment } from '@work/config';
import { NextResponse, type NextRequest } from 'next/server';

import { publicOrigin } from '../../../middleware';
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
  const environment = loadPortalProcessEnvironment();
  const config = androidAppLinkConfig(environment);
  // The host the browser is on (as the middleware works it out), never Next's internal one: the
  // app's link filter names the public host.
  const host = new URL(environment.WORK_PUBLIC_ORIGIN ?? publicOrigin(request)).host;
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
