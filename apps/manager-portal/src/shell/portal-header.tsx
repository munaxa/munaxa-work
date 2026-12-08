import type { ReactNode } from 'react';

import type { WaitingItem } from '../team/waiting';
import { SignOut } from './sign-out';
import { WaitingBell } from './waiting-bell';
import { otherThan, type Language, type Translate } from './locale';
import { organisationSwitchHref } from './session';

/**
 * The portal's header: the product, the reader's language switch, the organisation switch, the
 * bell with what waits for the manager (when the team could be read), and sign-out.
 */
export const PortalHeader = ({
  t,
  language,
  basePath,
  signedIn,
  waiting,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly basePath: string;
  readonly signedIn: boolean;
  readonly waiting?: readonly WaitingItem[];
}): ReactNode => (
  <header className="dark work-band flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 sm:px-5">
    {/*
     * The full-colour logo on a white tile. The brand's on-dark artwork keeps a burgundy symbol,
     * which vanished on the burgundy band (owner feedback, 1 Dec 2026).
     */}
    <a
      href={`${basePath}/?lang=${language}`}
      aria-label="Munaxa Work"
      className="inline-flex items-center rounded-lg bg-white px-2.5 py-1.5"
    >
      <img src="/branding/work/logos/horizontal-lockup.png" alt="" width={128} height={26} />
    </a>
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
      {signedIn && waiting !== undefined ? <WaitingBell items={waiting} t={t} /> : null}
      {signedIn ? <SignOut label={t('portal.signOut')} home={`${basePath}/`} /> : null}
    </nav>
  </header>
);
