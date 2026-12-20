import { Alert, buttonVariants } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { GoToSignIn } from './go-to-sign-in';
import { organisationSwitchHref, signInLocation } from './session';
import type { Translate } from './locale';

export type AccessProblem =
  'unauthenticated' | 'no-membership' | 'forbidden' | 'unavailable' | 'not-linked';

const MESSAGE: Record<AccessProblem, string> = {
  unauthenticated: 'portal.state.unauthenticated',
  'no-membership': 'portal.state.noMembership',
  forbidden: 'portal.state.forbidden',
  unavailable: 'portal.state.unavailable',
  'not-linked': 'portal.state.notLinked',
};

/**
 * Why the portal cannot show the reader their page, said in their terms.
 *
 * Not signed in, signed in to no organisation, signed in without the role, and not linked to an
 * employee record are four different problems with four different people who can fix them, so
 * they are never collapsed into "you are not signed in" (walkthrough H-3).
 */
export const AccessState = ({
  problem,
  t,
  signInUrl,
  returnTo,
}: {
  readonly problem: AccessProblem;
  readonly t: Translate;
  readonly signInUrl: string | undefined;
  readonly returnTo: string;
}): ReactNode => (
  <Alert tone={problem === 'unavailable' ? 'warning' : 'info'} title={t(MESSAGE[problem])}>
    {problem === 'unauthenticated' ? (
      signInUrl === undefined ? (
        <p className="text-sm">{t('portal.state.noSignIn')}</p>
      ) : (
        <GoToSignIn href={signInLocation(signInUrl, returnTo)}>
          <a
            className={buttonVariants('default', 'md', 'mt-2')}
            href={signInLocation(signInUrl, returnTo)}
          >
            {t('portal.state.signIn')}
          </a>
        </GoToSignIn>
      )
    ) : null}
    {problem === 'no-membership' ? (
      <div className="mt-2 flex flex-col gap-2">
        <a
          className={buttonVariants('default', 'md', 'self-start')}
          href={organisationSwitchHref(languageOf(returnTo), returnTo)}
        >
          {t('portal.state.openMyCompany')}
        </a>
        <p className="text-sm">{t('portal.state.askHr')}</p>
      </div>
    ) : null}
  </Alert>
);

/** The reader's language, from the address this screen returns to. */
const languageOf = (returnTo: string): string =>
  new URL(returnTo, 'https://portal.invalid').searchParams.get('lang') ?? 'en';
