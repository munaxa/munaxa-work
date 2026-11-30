import { NextResponse, type NextRequest } from 'next/server';

import { publicOrigin } from '../../../middleware';
import {
  LANGUAGE_COOKIE,
  LANGUAGE_COOKIE_SECONDS,
  returnInLanguage,
} from '../../../shell/language-choice';
import { isLanguage } from '../../../shell/locale';
import { PORTAL_COOKIE } from '../../../shell/session-continuity';

/**
 * Remembers a language choice in this browser and returns to the same screen in it (M-3).
 *
 * A `GET`, because it is reached by a link and changes nothing but this browser's display language:
 * a page elsewhere that sent somebody here would at worst show them their portal in the other
 * language, which they can switch back. The return address is always this portal's own
 * (`safeReturnTo`), so this cannot be used to send anybody to another site.
 */
export const GET = (request: NextRequest): NextResponse => {
  const requested = request.nextUrl.searchParams.get('to') ?? undefined;
  const language = isLanguage(requested) ? requested : 'en';
  const back = request.nextUrl.searchParams.get('back') ?? undefined;

  const response = NextResponse.redirect(
    new URL(returnInLanguage(back, language), publicOrigin(request)),
    303,
  );
  response.headers.set('cache-control', 'no-store');
  response.cookies.set(LANGUAGE_COOKIE, language, {
    ...PORTAL_COOKIE,
    maxAge: LANGUAGE_COOKIE_SECONDS,
  });
  return response;
};
