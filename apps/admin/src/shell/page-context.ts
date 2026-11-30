import { FLASH_PARAMETER, readFlash, type Flash } from './form-result';
import { isLanguage, translator, type Language, type Translate } from './locale';
import { currentProfile, type SessionProfile } from './session-profile';

/**
 * What every screen with a form needs before it renders: the reader's language, the message the
 * last form left for this page, the person's grants, and the address forms on it return to.
 */

export type SearchParameters = Record<string, string | string[] | undefined>;

export const single = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

export interface PageContext {
  readonly language: Language;
  readonly t: Translate;
  readonly flash: Flash | undefined;
  readonly profile: SessionProfile | undefined;
  /** This page's own address in the reader's language: where its forms send the person back. */
  readonly back: string;
  readonly parameter: (name: string) => string | undefined;
}

export const pageContext = async (
  pathname: string,
  searchParams: Promise<SearchParameters>,
): Promise<PageContext> => {
  const parameters = await searchParams;
  const requested = single(parameters['lang']);
  const language: Language = isLanguage(requested) ? requested : 'en';
  const [flash, profile] = await Promise.all([
    readFlash(single(parameters[FLASH_PARAMETER])),
    currentProfile(),
  ]);
  return {
    language,
    t: translator(language),
    flash,
    profile,
    back: `${pathname}?lang=${language}`,
    parameter: (name) => single(parameters[name]),
  };
};

/** Today as a civil date (`YYYY-MM-DD`) in UTC: a sensible default for an "effective from" field. */
export const today = (): string => new Date().toISOString().slice(0, 10);
