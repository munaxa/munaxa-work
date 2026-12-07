import { Page } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { cookies } from 'next/headers';

import { AccessState, type AccessProblem } from './access-state';
import { apiGet, signInUrl, type ApiOutcome } from './api';
import { BASE_PATH } from './base-path';
import { directionOf, isLanguage, translator, type Language, type Translate } from './locale';
import { Notice } from './notice';
import { PortalHeader } from './portal-header';
import { PortalTabs, type Tab } from './portal-tabs';
import { PLATFORM_SESSION_COOKIE, accessTokenIssuedAt } from './session';
import { SessionKeepAlive } from './session-keep-alive';
import type { MyProfile } from '../leave/views';

/**
 * The frame every page of the employee website sits in (owner ask 7 Dec 2026: "it consists of one
 * scrolling page without a menu"): the header band, the menu of pages, what the last action said,
 * and the page itself, once the reader is known to be a linked employee.
 *
 * Each page reads only the reader's own records through self-service routes that resolve "own"
 * from the session on the server, so no page can be pointed at somebody else.
 */

export type Parameters = Record<string, string | string[] | undefined>;

export interface MeContext {
  readonly profile: MyProfile;
  readonly language: Language;
  readonly t: Translate;
  readonly parameters: Parameters;
}

export interface MePageProps {
  readonly searchParams: Promise<Parameters>;
}

export const single = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/** An answer's value, or nothing when the route refused or failed: a page then shows less. */
export const valueOf = <TValue,>(outcome: ApiOutcome<TValue>): TValue | undefined =>
  outcome.kind === 'ok' ? outcome.value : undefined;

const problemOf = (outcome: ApiOutcome<MyProfile>): AccessProblem | undefined => {
  switch (outcome.kind) {
    case 'ok':
      return outcome.value.employment === undefined ? 'not-linked' : undefined;
    case 'unauthenticated':
    case 'no-membership':
    case 'forbidden':
      return outcome.kind;
    default:
      return 'unavailable';
  }
};

/** A page of the website: `body` runs only for a signed-in, linked employee. */
export const mePage =
  (tab: Tab, body: (context: MeContext) => Promise<ReactNode> | ReactNode) =>
  async ({ searchParams }: MePageProps): Promise<ReactNode> => {
    const parameters = await searchParams;
    const requested = single(parameters['lang']);
    const language: Language = isLanguage(requested) ? requested : 'en';
    const t = translator(language);
    const profile = await apiGet<MyProfile>('/me/leave/profile');
    const problem = problemOf(profile);
    const signedIn = profile.kind !== 'unauthenticated';
    const token = (await cookies()).get(PLATFORM_SESSION_COOKIE)?.value;
    const renewedAt = token === undefined ? undefined : accessTokenIssuedAt(token);

    return (
      <main lang={language} dir={directionOf(language)} className="mx-auto max-w-5xl p-4 sm:p-8">
        <Page gap={6}>
          <PortalHeader t={t} language={language} basePath={BASE_PATH} signedIn={signedIn} />
          {problem === undefined && profile.kind === 'ok' ? (
            <>
              <PortalTabs
                active={tab}
                t={t}
                language={language}
                manager={profile.value.directReports > 0}
              />
              <Notice
                notice={single(parameters['notice'])}
                reason={single(parameters['reason'])}
                t={t}
              />
              {await body({ profile: profile.value, language, t, parameters })}
            </>
          ) : (
            <AccessState
              problem={problem ?? 'unavailable'}
              t={t}
              signInUrl={signInUrl()}
              returnTo={`${BASE_PATH}/?lang=${language}`}
            />
          )}
        </Page>
        {signedIn ? <SessionKeepAlive {...(renewedAt === undefined ? {} : { renewedAt })} /> : null}
      </main>
    );
  };
