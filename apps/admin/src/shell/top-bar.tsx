'use client';

import type { ReactNode } from 'react';
import { SidebarTrigger, TopBar, type NavigationGroup } from '@munaxa/ui';

import { NAVIGATION, UNTITLED_GROUP, isCurrent } from './navigation';
import { otherThan, type Language, type Translate } from './locale';
import { SignOutButton } from './sign-out-button';
import { AccountMenu, Clock, JumpTo, type JumpGroup } from './top-bar-tools';
import type { ShellSession } from './shell-session';

/**
 * The top bar of every Admin screen (2 Dec 2026 restyle): where the reader is, the search for
 * people and screens, and the clock, the language switch and the account menu on the far side. Kept apart from
 * the rail and the frame in `workspace-shell.tsx` so each file stays within the size budget.
 */

/** A bilingual name in the reader's language, falling back to the other one rather than nothing. */
export const nameIn = (
  name: { readonly en?: string; readonly ar?: string } | undefined,
  language: Language,
): string | undefined => {
  const chosen = language === 'ar' ? (name?.ar ?? name?.en) : (name?.en ?? name?.ar);
  return chosen === undefined || chosen.trim() === '' ? undefined : chosen;
};

/**
 * Switching language goes through `/session/language`, which remembers the choice in this browser
 * (M-3) and sends the reader back to the same screen in the other language.
 */
const switchTo = (pathname: string, language: Language): string =>
  `/session/language?to=${language}&back=${encodeURIComponent(pathname)}`;

/**
 * The two-language switch.
 *
 * A link rather than a control with state: the language *is* the URL, so switching is navigation,
 * and a button would need client state that the address bar already holds. It names the language it
 * switches to, in that language, which is the one label a reader of either language can read.
 *
 * A plain anchor, like every link in this portal — see the note on `SidebarNav` below.
 */
const LanguageSwitch = ({
  pathname,
  language,
  label,
  target,
}: {
  readonly pathname: string;
  readonly language: Language;
  readonly label: string;
  readonly target: string;
}): ReactNode => (
  <a
    href={switchTo(pathname, otherThan(language))}
    hrefLang={otherThan(language)}
    lang={otherThan(language)}
    aria-label={`${label}: ${target}`}
    className="rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
  >
    {target}
  </a>
);

/** Where the reader is, as the demo's breadcrumb says it: the menu group, then the screen. */
const Trail = ({
  t,
  pathname,
}: {
  readonly t: Translate;
  readonly pathname: string;
}): ReactNode => {
  const section = NAVIGATION.find((group) =>
    group.destinations.some((entry) => isCurrent(entry, pathname)),
  );
  const screen = section?.destinations.find((entry) => isCurrent(entry, pathname));
  if (section === undefined || screen === undefined) return null;
  const crumbs = [
    ...(section.key === UNTITLED_GROUP ? [] : [t(`admin.group.${section.key}`)]),
    t(`admin.nav.${screen.key}`),
  ];
  return (
    <nav aria-label={t('admin.shell.trail')} className="hidden min-w-0 xl:block">
      <ol className="flex items-center gap-1.5 text-sm text-muted-foreground">
        {crumbs.map((crumb, index) => (
          <li key={crumb} className="flex min-w-0 items-center gap-1.5">
            {index === 0 ? null : (
              <span aria-hidden="true" className="text-border">
                /
              </span>
            )}
            <span
              className={
                index === crumbs.length - 1 ? 'truncate font-medium text-foreground' : 'truncate'
              }
              {...(index === crumbs.length - 1 ? { 'aria-current': 'page' as const } : {})}
            >
              {crumb}
            </span>
          </li>
        ))}
      </ol>
    </nav>
  );
};

/** The rail's groups again, for the search: same names, same filter. */
const jumpGroups = (groups: NavigationGroup[]): JumpGroup[] =>
  groups.map((group) => ({
    id: group.id ?? '',
    ...(group.title === undefined ? {} : { title: group.title }),
    items: group.items.map((item) => ({
      id: item.id ?? item.href,
      label: item.label,
      href: item.href,
    })),
  }));

/**
 * The top bar's right-hand side: the clock, the language switch, and the person's account menu
 * (who is signed in (H-3), in which company with the way to another (Identity ADR-0010), two-step
 * sign-in and signing out).
 */
const HeaderActions = ({
  t,
  session,
  pathname,
  language,
}: {
  readonly t: Translate;
  readonly session: ShellSession;
  readonly pathname: string;
  readonly language: Language;
}): ReactNode => {
  const person = nameIn(session.displayName, language);
  const company = nameIn(session.organizationName, language);
  const back = encodeURIComponent(pathname);
  return (
    <div className="flex items-center gap-2">
      <Clock language={language} />
      <LanguageSwitch
        pathname={pathname}
        language={language}
        label={t('admin.shell.language')}
        target={t(otherThan(language) === 'ar' ? 'admin.shell.arabic' : 'admin.shell.english')}
      />
      {!session.signedIn ? null : person === undefined ? (
        <SignOutButton label={t('admin.shell.signOut')} destination={session.signOutDestination} />
      ) : (
        <AccountMenu
          name={person}
          company={company}
          label={`${t('admin.shell.account')}: ${person}`}
          switchLabel={t('admin.shell.switchOrganisation')}
          switchHref={`/api/auth/organisations?lang=${language}&returnTo=${back}`}
          twoStepLabel={t('admin.shell.recoveryCodes')}
          twoStepHref={`/api/auth/mfa/recovery-codes?lang=${language}&product=work&returnTo=${back}`}
          signOutLabel={t('admin.shell.signOut')}
          signOutDestination={session.signOutDestination}
        />
      )}
    </div>
  );
};

/**
 * The top bar: where the reader is, the search for people and screens, and the clock, language and
 * account on the far side. It stays at the top while the page scrolls under it.
 */
export const WorkTopBar = ({
  t,
  session,
  pathname,
  language,
  groups,
}: {
  readonly t: Translate;
  readonly session: ShellSession;
  readonly pathname: string;
  readonly language: Language;
  readonly groups: NavigationGroup[];
}): ReactNode => (
  <TopBar
    sticky
    className="work-topbar"
    actions={<HeaderActions t={t} session={session} pathname={pathname} language={language} />}
  >
    <SidebarTrigger label={t('admin.shell.openNavigation')} />
    <Trail t={t} pathname={pathname} />
    {session.signedIn ? (
      <div className="min-w-0 flex-1 xl:ms-4">
        <JumpTo
          groups={jumpGroups(groups)}
          label={t('admin.shell.jumpTo')}
          placeholder={t('admin.shell.jumpPlaceholder')}
          empty={t('admin.shell.jumpEmpty')}
          language={language}
          people={{
            heading: t('admin.shell.searchPeople'),
            searching: t('admin.shell.searching'),
            ended: t('admin.shell.searchEnded'),
          }}
        />
      </div>
    ) : null}
  </TopBar>
);
