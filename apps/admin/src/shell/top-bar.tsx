'use client';

import type { ReactNode } from 'react';
import { SidebarTrigger, TopBar } from '@munaxa/ui';

import { LABEL_KEYS, UNTITLED_GROUP, hrefIn } from './navigation';
import { otherThan, translator, type Language, type Translate } from './locale';
import { NewMenu, type NewMenuEntry } from './new-menu';
import { quickActionsFor } from './quick-actions';
import { AccountMenu, JumpTo, type JumpGroup } from './top-bar-tools';
import { AlertsBell } from './alerts-bell';
import { UiIcon } from './ui-icons';
import { offersOrganisationSwitch, type ShellSession } from './shell-session';
import type { RailGroup, RailItem } from './work-nav';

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
 * A plain anchor, like every link in this portal — see the note in `workspace-shell.tsx`.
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
    className="flex h-10 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-foreground hover:bg-muted"
  >
    <UiIcon name="globe" size={22} className="text-muted-foreground" />
    <span className="hidden sm:inline">{target}</span>
  </a>
);

interface Crumb {
  readonly label: string;
  readonly href: string;
}

/** Where a menu item leads: its own screen, or its first screen when it is a folder. */
const landing = (item: RailItem): string => item.children?.[0]?.href ?? item.href;

/**
 * Where the reader is, as the demo's breadcrumb says it: the menu group, the folder when the screen
 * sits in one, then the screen — read from the rail itself, so the two always agree. Every step is
 * a link (owner, 14 Dec 2026): the group opens its first screen, the folder its first screen, and
 * the screen itself its own start, so "Attendance" on the Exceptions view goes back to Overview.
 */
const trailOf = (groups: readonly RailGroup[]): readonly Crumb[] => {
  for (const group of groups) {
    for (const item of group.items) {
      const child = item.children?.find((each) => each.current);
      const first = group.items[0];
      const head =
        group.key === UNTITLED_GROUP || group.title === undefined || first === undefined
          ? []
          : [{ label: group.title, href: landing(first) }];
      if (child !== undefined) {
        return [
          ...head,
          { label: item.label, href: landing(item) },
          { label: child.label, href: child.href },
        ];
      }
      if (item.current && item.key !== 'home')
        return [...head, { label: item.label, href: landing(item) }];
    }
  }
  return [];
};

/**
 * Where the reader is, at the top of the page (10 Dec 2026 mockups: "⌂ › People / Employees / All
 * employees"), read from the rail itself so the two always agree. Absent on a screen that is not
 * inside a group, such as Home and Approvals, where the banner already says it.
 */
export const PageTrail = ({
  t,
  groups,
  language,
}: {
  readonly t: Translate;
  readonly groups: readonly RailGroup[];
  readonly language: Language;
}): ReactNode => {
  // A folder named like its group ("الموظفون / الموظفون" in Arabic) is said once.
  const crumbs = trailOf(groups).filter(
    (crumb, index, all) => crumb.label !== all[index - 1]?.label,
  );
  if (crumbs.length < 2) return null;
  return (
    <nav
      aria-label={t('admin.shell.trail')}
      className="mx-auto w-full max-w-[96rem] px-6 pt-5 md:px-8"
    >
      <ol className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <li className="flex items-center gap-2">
          <a data-soft-link href={hrefIn('/', language)} className="hover:text-primary">
            <UiIcon name="home" size={18} />
            <span className="sr-only">{t('admin.nav.home')}</span>
          </a>
          <span aria-hidden="true" className="rtl:-scale-x-100">
            ›
          </span>
        </li>
        {crumbs.map((crumb, index) => (
          <li key={`${String(index)}-${crumb.label}`} className="flex min-w-0 items-center gap-2">
            {index === 0 ? null : <span aria-hidden="true">/</span>}
            <a
              data-soft-link
              href={crumb.href}
              className={`truncate underline-offset-4 hover:text-primary hover:underline ${
                index === crumbs.length - 1 ? 'font-semibold text-primary' : ''
              }`}
              {...(index === crumbs.length - 1 ? { 'aria-current': 'page' as const } : {})}
            >
              {crumb.label}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
};

/**
 * The rail's screens again, for the search: same names, same filter, and every screen inside a
 * folder as well, named with its folder ("Attendance › Days") so a search for either word finds it.
 */
const keywordsOf = (key: string, language: Language): string => {
  const other = translator(otherThan(language));
  const own = translator(language);
  const name = LABEL_KEYS[key];
  const extra = [own(`admin.keywords.${key}`), other(`admin.keywords.${key}`)].filter(
    (words) => !words.startsWith('admin.keywords.'),
  );
  return [name === undefined ? '' : other(name), ...extra].join(' ');
};

const jumpItems = (item: RailItem, language: Language): JumpGroup['items'] =>
  item.children === undefined
    ? [
        {
          id: item.key,
          label: item.label,
          href: item.href,
          keywords: keywordsOf(item.key, language),
        },
      ]
    : item.children.map((child) => ({
        id: child.key,
        icon: item.key,
        label: `${item.label} › ${child.label}`,
        href: child.href,
        keywords: `${keywordsOf(item.key, language)} ${keywordsOf(child.key, language)}`,
      }));

const jumpGroups = (
  groups: readonly RailGroup[],
  actions: readonly NewMenuEntry[],
  title: string,
  language: Language,
): JumpGroup[] => [
  ...groups.map((group) => ({
    id: group.key,
    ...(group.title === undefined ? {} : { title: group.title }),
    items: group.items.flatMap((item) => jumpItems(item, language)),
  })),
  ...(actions.length === 0
    ? []
    : [
        {
          id: 'new',
          title,
          items: actions.map((action) => ({
            id: `new-${action.key}`,
            icon: action.icon,
            label: action.label,
            href: action.href,
          })),
        },
      ]),
];

/** The New menu's entries for this person, in their language. */
const newEntries = (
  t: Translate,
  language: Language,
  grants: readonly string[] | undefined,
): NewMenuEntry[] =>
  quickActionsFor(grants).map((action) => ({
    key: action.key,
    href: hrefIn(action.href, language),
    label: t(`admin.new.${action.key}`),
    hint: t(`admin.new.${action.key}Hint`),
    icon: action.icon,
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
    <div className="flex items-center gap-1.5">
      <LanguageSwitch
        pathname={pathname}
        language={language}
        label={t('admin.shell.language')}
        target={t(otherThan(language) === 'ar' ? 'admin.shell.arabic' : 'admin.shell.english')}
      />
      {session.signedIn ? <AlertsBell t={t} language={language} counts={session.counts} /> : null}
      {/* An account without a display name still gets the menu (owner test 31 Dec 2026: "where is
          the profile icon"): it used to fall back to a bare Sign out, which hid the company,
          switching organisation, two-step sign-in and passkeys. */}
      {!session.signedIn ? null : (
        <AccountMenu
          name={person ?? t('admin.shell.account')}
          company={company}
          label={`${t('admin.shell.account')}: ${person ?? company ?? ''}`}
          {...(offersOrganisationSwitch(session)
            ? {
                switchLabel: t('admin.shell.switchOrganisation'),
                switchHref: `/api/auth/organisations?lang=${language}&returnTo=${back}`,
              }
            : {})}
          twoStepLabel={t('admin.shell.recoveryCodes')}
          twoStepHref={`/api/auth/mfa/recovery-codes?lang=${language}&product=work&returnTo=${back}`}
          passkeysLabel={t('admin.shell.passkeys')}
          passkeysHref={`/api/auth/passkeys?lang=${language}&product=work`}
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
  readonly groups: readonly RailGroup[];
}): ReactNode => {
  const actions = session.signedIn ? newEntries(t, language, session.grants) : [];
  return (
    <TopBar
      sticky
      className="work-topbar"
      actions={
        <div className="flex items-center gap-2">
          <NewMenu label={t('admin.new.button')} entries={actions} />
          <HeaderActions t={t} session={session} pathname={pathname} language={language} />
        </div>
      }
    >
      <SidebarTrigger label={t('admin.shell.openNavigation')} />
      {session.signedIn ? (
        <div className="work-search min-w-0 max-w-2xl flex-1">
          <JumpTo
            groups={jumpGroups(groups, actions, t('admin.new.title'), language)}
            label={t('admin.shell.jumpTo')}
            empty={t('admin.shell.jumpEmpty')}
            language={language}
            people={{
              heading: t('admin.shell.searchPeople'),
              searching: t('admin.shell.searching'),
              ended: t('admin.shell.searchEnded'),
            }}
            window={{
              title: t('admin.shell.jumpTo'),
              placeholder: t('admin.shell.jumpPlaceholder'),
              close: t('admin.shell.searchClose'),
              cancel: t('admin.shell.searchCancel'),
              clear: t('admin.shell.searchClear'),
              move: t('admin.shell.searchHintMove'),
              open: t('admin.shell.searchHintOpen'),
              closeHint: t('admin.shell.searchHintClose'),
            }}
          />
        </div>
      ) : null}
    </TopBar>
  );
};
