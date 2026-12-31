import type { ReactNode } from 'react';

import { cookies } from 'next/headers';

import { AccessState, type AccessProblem } from './access-state';
import { apiGet, signInUrl, type ApiOutcome } from './api';
import { BASE_PATH } from './base-path';
import {
  directionOf,
  isLanguage,
  named,
  otherThan,
  translator,
  type Language,
  type Translate,
} from './locale';
import { Notice } from './notice';
import { tabHref } from './portal-tabs';
import { PLATFORM_SESSION_COOKIE, accessTokenIssuedAt } from './session';
import { SessionKeepAlive } from './session-keep-alive';
import { AlertsBell, type UnreadAnnouncement } from './alerts-bell';
import { SearchBox } from './search-box';
import { SideNav, menuSearchEntries, type NavKey } from './side-nav';
import { TopBar } from './top-bar';
import type { MyProfile } from '../leave/views';

/**
 * The frame every page of the employee website sits in (redesign after the owner's mockups,
 * 10 Dec 2026): the dark maroon menu on the start side, the white bar along the top, what the last
 * action said, and the page itself, once the reader is known to be a linked employee.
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

export const problemOf = (outcome: ApiOutcome<MyProfile>): AccessProblem | undefined => {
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

/** Where each menu entry's page is, for the language switch. */
const pathOf = (nav: NavKey, language: Language): string =>
  nav === 'requests.new'
    ? tabHref('requests', language, '/new')
    : nav === 'attendance.requests'
      ? tabHref('attendance', language, '/requests')
      : nav === 'team'
        ? `/team/?lang=${language}`
        : tabHref(nav, language);

export const languageOf = (parameters: Parameters): Language => {
  const requested = single(parameters['lang']);

  return isLanguage(requested) ? requested : 'en';
};

interface Alerts {
  readonly announcements: readonly (UnreadAnnouncement & { readonly read: boolean })[];
  readonly missedPunches: number;
  /** False only when Identity said the account has one organisation: nothing to switch to. */
  readonly switchOrganisation: boolean;
}

/**
 * What the bell and the search need on every page: the announcements meant for the reader and how
 * many days still miss a clock-in or clock-out. Either read failing only leaves its part out.
 */
const alertsOf = async (): Promise<Alerts> => {
  const [announcements, attendance, session] = await Promise.all([
    apiGet<{ readonly items: readonly (UnreadAnnouncement & { readonly read: boolean })[] }>(
      '/me/announcements',
    ),
    apiGet<{ readonly missedPunches?: readonly unknown[] }>('/me/attendance'),
    apiGet<{ readonly severalOrganisations?: boolean }>('/session/me'),
  ]);

  return {
    announcements: announcements.kind === 'ok' ? announcements.value.items : [],
    missedPunches: attendance.kind === 'ok' ? (attendance.value.missedPunches?.length ?? 0) : 0,
    switchOrganisation: session.kind !== 'ok' || session.value.severalOrganisations !== false,
  };
};

interface Chrome {
  readonly problem: AccessProblem | undefined;
  readonly linked: MyProfile | undefined;
  readonly name: string | undefined;
  readonly employeeNumber: string | undefined;
  readonly switchOrganisation: boolean;
  readonly menu: ReactNode;
  readonly search: ReactNode;
  readonly bell: ReactNode;
}

/** The chrome of somebody who is not a linked employee: no menu, search or bell. */
const UNLINKED: Omit<Chrome, 'problem'> = {
  linked: undefined,
  name: undefined,
  employeeNumber: undefined,
  switchOrganisation: true,
  menu: null,
  search: null,
  bell: null,
};

/**
 * The menu and the top bar's tools for a linked employee: their pages, their announcements and
 * what is still open for them. Nothing of it for anybody else.
 */
const chromeOf = async (
  profile: ApiOutcome<MyProfile>,
  nav: NavKey,
  t: Translate,
  language: Language,
): Promise<Chrome> => {
  const problem = problemOf(profile);
  const linked = problem === undefined && profile.kind === 'ok' ? profile.value : undefined;

  if (linked === undefined) return { ...UNLINKED, problem };

  const alerts = await alertsOf();
  const manager = linked.directReports > 0;

  return {
    problem,
    linked,
    name: named(linked.employment?.name, language),
    employeeNumber: linked.employment?.employmentNumber,
    switchOrganisation: alerts.switchOrganisation,
    menu: (
      <SideNav
        active={nav}
        t={t}
        language={language}
        manager={manager}
        unread={alerts.announcements.some((item) => !item.read)}
        switchOrganisation={alerts.switchOrganisation}
      />
    ),
    search: (
      <SearchBox
        entries={[
          ...menuSearchEntries(t, language, manager),
          ...alerts.announcements.map((item) => ({
            label: named(item.title, language) ?? '—',
            href: `${tabHref('announcements', language)}#a-${item.announcementId}`,
            hint: t('portal.tabs.announcements'),
          })),
        ]}
        label={t('ui.search.label')}
        placeholder={t('ui.search.placeholder')}
        noResults={t('ui.search.noResults')}
      />
    ),
    bell: (
      <AlertsBell
        unread={alerts.announcements.filter((item) => !item.read)}
        missedPunches={alerts.missedPunches}
        t={t}
        language={language}
      />
    ),
  };
};

/** Keeps the session alive, from when Identity last renewed it, before its idle limit. */
const KeepAlive = async (): Promise<ReactNode> => {
  const token = (await cookies()).get(PLATFORM_SESSION_COOKIE)?.value;
  const renewedAt = token === undefined ? undefined : accessTokenIssuedAt(token);

  return <SessionKeepAlive {...(renewedAt === undefined ? {} : { renewedAt })} />;
};

/** Why the page cannot be shown, and who can fix it. */
const NotShown = ({
  problem,
  t,
  returnTo,
}: {
  readonly problem: AccessProblem;
  readonly t: Translate;
  readonly returnTo: string;
}): ReactNode => (
  <div className="mx-auto w-full max-w-2xl">
    <AccessState problem={problem} t={t} signInUrl={signInUrl()} returnTo={returnTo} />
  </div>
);

/** The menu on the start side, kept in view while the page scrolls. */
const Rail = ({ menu }: { readonly menu: ReactNode }): ReactNode =>
  menu === null ? null : (
    <aside className="me-rail hidden lg:block">
      <div className="sticky top-0 h-screen">{menu}</div>
    </aside>
  );

/**
 * The frame around a page: the menu and the top bar for a linked employee, or why the page cannot
 * be shown. Used by every page, including a payslip, so all of them look and behave alike.
 */
export const MeFrame = async ({
  nav,
  language,
  profile,
  switchLanguageHref,
  returnTo,
  notice,
  children,
}: {
  readonly nav: NavKey;
  readonly language: Language;
  readonly profile: ApiOutcome<MyProfile>;
  readonly switchLanguageHref?: string;
  readonly returnTo?: string;
  readonly notice?: ReactNode;
  readonly children: (profile: MyProfile) => Promise<ReactNode> | ReactNode;
}): Promise<ReactNode> => {
  const t = translator(language);
  const chrome = await chromeOf(profile, nav, t, language);
  const signedIn = profile.kind !== 'unauthenticated';

  return (
    <div
      lang={language}
      dir={directionOf(language)}
      className="me-shell min-h-screen lg:grid lg:grid-cols-[16.5rem_minmax(0,1fr)]"
    >
      <Rail menu={chrome.menu} />
      <div className="flex min-w-0 flex-col">
        <TopBar
          t={t}
          language={language}
          switchLanguageHref={switchLanguageHref ?? pathOf(nav, otherThan(language))}
          name={chrome.name}
          employeeNumber={chrome.employeeNumber}
          switchOrganisation={chrome.switchOrganisation}
          signedIn={signedIn}
          menu={chrome.menu}
          extras={chrome.search}
          bell={chrome.bell}
        />
        <main className="mx-auto flex w-full max-w-[96rem] flex-col gap-5 p-4 lg:p-6">
          {chrome.linked === undefined ? (
            <NotShown
              problem={chrome.problem ?? 'unavailable'}
              t={t}
              returnTo={returnTo ?? `${BASE_PATH}/?lang=${language}`}
            />
          ) : (
            <>
              {notice}
              {await children(chrome.linked)}
            </>
          )}
        </main>
      </div>
      {signedIn ? <KeepAlive /> : null}
    </div>
  );
};

/** A page of the website: `body` runs only for a signed-in, linked employee. */
export const mePage =
  (nav: NavKey, body: (context: MeContext) => Promise<ReactNode> | ReactNode) =>
  async ({ searchParams }: MePageProps): Promise<ReactNode> => {
    const parameters = await searchParams;
    const language = languageOf(parameters);
    const t = translator(language);
    const profile = await apiGet<MyProfile>('/me/leave/profile');

    return (
      <MeFrame
        nav={nav}
        language={language}
        profile={profile}
        notice={
          <Notice
            notice={single(parameters['notice'])}
            reason={single(parameters['reason'])}
            t={t}
          />
        }
      >
        {(linked) => body({ profile: linked, language, t, parameters })}
      </MeFrame>
    );
  };
