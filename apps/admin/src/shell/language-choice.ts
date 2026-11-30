import { isLanguage, type Language } from './locale';
import { safeReturnTo } from './session-continuity';

/**
 * Remembering the reader's language in this browser (M-3).
 *
 * The language of every screen is still `?lang=` in the address, so a link keeps its language and
 * a screen can be shared in either one. What was missing is a memory: an Arabic reader who opened a
 * link without `?lang=` got English, and the company's own default language was never consulted.
 *
 * The choice lives in a cookie this portal sets when the reader switches language, or once from the
 * person's (or the company's) configured language. The middleware reads it and adds `?lang=` to an
 * address that names none, so every screen keeps reading the language from one place.
 */

export const LANGUAGE_COOKIE = 'munaxa_work_lang';
export const LANGUAGE_COOKIE_SECONDS = 60 * 60 * 24 * 365;

/** The request header the middleware uses to tell the root layout the page's language. */
export const LANGUAGE_HEADER = 'x-munaxa-work-language';
/** Whether the address named a language (`param`), the cookie did (`cookie`), or nothing did. */
export const LANGUAGE_SOURCE_HEADER = 'x-munaxa-work-language-source';
/** The path and query being rendered, for the layout's one-time redirect to the language route. */
export const PATH_HEADER = 'x-munaxa-work-path';

export const LANGUAGE_ROUTE = '/session/language';

export type LanguageSource = 'param' | 'cookie' | 'none';

export interface LanguageDecision {
  readonly language: Language;
  readonly source: LanguageSource;
  /** An address to redirect to so that it names the remembered language. */
  readonly redirectTo?: string;
}

const isPage = (pathname: string): boolean =>
  !pathname.startsWith('/_next') &&
  !pathname.startsWith('/api/') &&
  !pathname.startsWith('/session/') &&
  !/\.[a-z0-9]+$/i.test(pathname);

/**
 * What language a request is in, and whether it should first be sent to an address that says so.
 *
 * Only a `GET` of a page is redirected: a server action's `POST` must reach the page it was posted
 * to, and the session and asset routes have no language.
 */
export const languageDecision = (request: {
  readonly method: string;
  readonly pathname: string;
  readonly search: string;
  readonly cookie: string | undefined;
}): LanguageDecision => {
  const parameters = new URLSearchParams(request.search);
  const named = parameters.get('lang') ?? undefined;
  if (isLanguage(named)) return { language: named, source: 'param' };

  if (!isLanguage(request.cookie)) return { language: 'en', source: 'none' };

  if (request.method === 'GET' && isPage(request.pathname) && request.cookie === 'ar') {
    parameters.set('lang', 'ar');
    return {
      language: 'ar',
      source: 'cookie',
      redirectTo: `${request.pathname}?${parameters.toString()}`,
    };
  }
  return { language: request.cookie, source: 'cookie' };
};

/** Where the language route sends the reader: the same screen, naming the chosen language. */
export const returnInLanguage = (back: string | undefined, language: Language): string => {
  const url = new URL(safeReturnTo(back), 'http://portal.invalid');
  url.searchParams.set('lang', language);
  return `${url.pathname}${url.search}`;
};

/** The address of the language route for a choice, returning to `back`. */
export const chooseLanguage = (language: Language, back: string): string =>
  `${LANGUAGE_ROUTE}?to=${language}&back=${encodeURIComponent(safeReturnTo(back))}`;
