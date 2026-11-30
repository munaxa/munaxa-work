import { ProductLogo } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { SignOut } from './sign-out';
import { otherThan, type Language, type Translate } from './locale';
import { organisationSwitchHref } from './session';

/** The portal's header: the product, the reader's language switch, the organisation switch, and sign-out. */
export const PortalHeader = ({
  t,
  language,
  basePath,
  signedIn,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly basePath: string;
  readonly signedIn: boolean;
}): ReactNode => (
  <header className="dark work-band flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 sm:px-5">
    {/*
     * The full lockup at every width: the compact symbol has no version for a dark surface, so on
     * the burgundy band a phone would show burgundy on burgundy. The lockup's on-dark image fits.
     */}
    <ProductLogo variant="horizontal" height={30} priority />
    <nav className="flex items-center gap-2" aria-label={t('portal.title')}>
      <a
        className="text-sm underline underline-offset-4"
        href={`${basePath}/?lang=${otherThan(language)}`}
        lang={otherThan(language)}
      >
        {t('portal.switchLanguage')}
      </a>
      {signedIn ? (
        <a
          className="text-sm underline underline-offset-4"
          href={organisationSwitchHref(language, `${basePath}/`)}
        >
          {t('portal.switchOrganisation')}
        </a>
      ) : null}
      {signedIn ? <SignOut label={t('portal.signOut')} home={`${basePath}/`} /> : null}
    </nav>
  </header>
);
