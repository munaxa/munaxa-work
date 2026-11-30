import type { ReactNode } from 'react';

import { signInUrl } from '../../../shell/api';
import { isLanguage, translator } from '../../../shell/locale';
import { BASE_PATH } from '../../../shell/base-path';
import { safeReturnTo, signInLocation } from '../../../shell/session';
import { SessionRefresh } from '../../../shell/session-refresh';

interface PageProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const single = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/** Renews Identity's session in the browser, then returns to the page that needed it. */
const SessionRefreshPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const parameters = await searchParams;
  const requested = single(parameters['lang']);
  const t = translator(isLanguage(requested) ? requested : 'en');
  const returnTo = safeReturnTo(single(parameters['returnTo']), BASE_PATH);
  const signIn = signInUrl();

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-2 p-8">
      <SessionRefresh
        returnTo={returnTo}
        signInUrl={signIn}
        message={t('portal.session.refreshing')}
      />
      <noscript>
        <p className="text-sm">
          {t('portal.session.noScript')}{' '}
          <a
            className="underline underline-offset-4"
            href={signIn === undefined ? returnTo : signInLocation(signIn, returnTo)}
          >
            {t('portal.session.continue')}
          </a>
        </p>
      </noscript>
    </main>
  );
};

export default SessionRefreshPage;
