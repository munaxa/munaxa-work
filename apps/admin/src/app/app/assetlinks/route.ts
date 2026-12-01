import { loadPortalProcessEnvironment } from '@work/config';
import { NextResponse } from 'next/server';

import { androidAppLinkConfig, assetLinks } from '../../../mobile/app-links';

/**
 * `/.well-known/assetlinks.json` (rewritten here by next.config.mjs): which Android app may open
 * this host's sign-in return link. Not configured, it answers 404 and no app is trusted.
 */
export const GET = (): NextResponse => {
  const config = androidAppLinkConfig(loadPortalProcessEnvironment());
  if (config === undefined) return new NextResponse('Not found', { status: 404 });
  return NextResponse.json(assetLinks(config), {
    headers: { 'cache-control': 'public, max-age=300' },
  });
};

export const dynamic = 'force-dynamic';
