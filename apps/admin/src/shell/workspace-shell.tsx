'use client';

import type { ReactNode } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  AppShell,
  AppShellProvider,
  NavigationDrawer,
  ProductLogo,
  Sidebar,
  SidebarNav,
  SidebarTrigger,
  TopBar,
  type NavigationGroup,
} from '@munaxa/ui';

import { NAVIGATION, UNTITLED_GROUP, isCurrent, navigationFor } from './navigation';
import { navIcon } from './nav-icons';
import {
  directionOf,
  isLanguage,
  otherThan,
  translator,
  type Language,
  type Translate,
} from './locale';
import { SignOutButton } from './sign-out-button';
import { AccountMenu, Clock, JumpTo, type JumpGroup } from './top-bar-tools';

/**
 * The frame every Admin screen sits inside.
 *
 * Until this existed the portal had fifteen screens and no way to reach any of them from any other:
 * each page was a bare `<main>`, the root route was a card with a button that did nothing, and the
 * only navigation was the address bar. That is the single largest reason the product did not read
 * as one product, and none of it needed anything to be built — `@munaxa/ui` has shipped
 * `AppShell`, `Sidebar`, `SidebarNav`, `TopBar`, `NavigationDrawer` and `SkipLink` all along.
 *
 * **This is one of two client components in the portal, and it holds no business logic.** (The
 * other is `session-refresh.tsx`, which renews the session from the browser.) It knows
 * which screens exist, which one is being shown and which language the reader chose. It fetches
 * nothing, decides nothing about the domain, and renders no data.
 *
 * **Language and direction move together.** The reader's language is the `?lang=` every screen
 * already reads, so the switch changes one parameter and leaves the path alone. `dir` is set here,
 * on the element that wraps both the navigation and the content, because a shell that stayed
 * left-to-right around a right-to-left page is the exact defect `directionOf` exists to prevent.
 *
 * **Every link is a plain anchor.** `SidebarNav` takes a `renderLink` so a product can supply its
 * router's link element, and this one supplies none, which leaves the platform's own `<a>`. Two
 * reasons, and the second is the one that decided it: every screen here is server-rendered with
 * `cache: 'no-store'`, so a client-side transition would fetch the same page from the same server
 * and save a document parse; and `next/link` is a default export named `Link`, which this
 * workspace's naming rule refuses — a rule is changed by an ADR, never worked around, and a soft
 * navigation is not worth an ADR. When one is taken, this file is the only place that changes.
 *
 * **It offers no control that does nothing.** The search field finds *screens*, which is what it
 * can find, and says so ("Go to a screen"); there is no people search and no notification bell,
 * because neither has an endpoint. The account menu says who is signed in and for which company, and
 * offers switching company, two-step sign-in and signing out (H-3), because all of them are real.
 *
 * **The menu is the person's own.** It lists only the screens the person's Work permissions open
 * (`navigationFor`); a screen they would only be refused from is left out. That is a courtesy, not
 * the check: the API refuses the same requests whether or not the menu showed the way.
 */

/** What the frame knows about the person, read once on the server by the root layout. */
export interface ShellSession {
  readonly signedIn: boolean;
  readonly displayName?: { readonly en?: string; readonly ar?: string };
  readonly organizationName?: { readonly en?: string; readonly ar?: string };
  /** The person's Work permissions, or nothing when the API did not say. */
  readonly grants?: readonly string[];
  /** Where signing out lands: the sign-in page, or this portal's home. */
  readonly signOutDestination: string;
}

const nameIn = (
  name: { readonly en?: string; readonly ar?: string } | undefined,
  language: Language,
): string | undefined => {
  const chosen = language === 'ar' ? (name?.ar ?? name?.en) : (name?.en ?? name?.ar);
  return chosen === undefined || chosen.trim() === '' ? undefined : chosen;
};

/** Keeps the reader on the same screen and changes only the language. */
const withLanguage = (pathname: string, language: Language): string =>
  `${pathname}?lang=${language}`;

/**
 * Switching language goes through `/session/language`, which remembers the choice in this browser
 * (M-3) and sends the reader back to the same screen in the other language.
 */
const switchTo = (pathname: string, language: Language): string =>
  `/session/language?to=${language}&back=${encodeURIComponent(pathname)}`;

const groupsFor = (
  t: (key: string) => string,
  pathname: string,
  language: Language,
  grants: readonly string[] | undefined,
): NavigationGroup[] => {
  const groups: NavigationGroup[] = navigationFor(grants).map((section) => ({
    id: section.key,
    ...(section.key === UNTITLED_GROUP ? {} : { title: t(`admin.group.${section.key}`) }),
    items: section.destinations.map((entry) => ({
      id: entry.key,
      href: withLanguage(entry.href, language),
      label: t(`admin.nav.${entry.key}`),
      icon: navIcon(entry.key),
      active: isCurrent(entry, pathname),
    })),
  }));

  // Home leads the rail for everybody: it needs no permission, and it is where the brand goes too.
  const home = {
    id: 'home',
    href: withLanguage('/', language),
    label: t('admin.nav.home'),
    icon: navIcon('home'),
    active: pathname === '/',
  };
  const first = groups[0];
  if (first?.id === UNTITLED_GROUP) {
    return [{ ...first, items: [home, ...first.items] }, ...groups.slice(1)];
  }
  return [{ id: UNTITLED_GROUP, items: [home] }, ...groups];
};

/**
 * The rail: Work's deep maroon with white text and a pale pill for the current page (owner's choice
 * on 2 Dec 2026, "Dark menu like the demo", in Work's own colours), an icon on every item and a
 * hairline between groups. `work-rail` sets its colours as theme variables in `globals.css`, so the
 * platform components inside it are used unchanged.
 */
const RAIL = 'work-rail';

/**
 * Which company the reader is working in, and the way to another (Identity ADR-0010), at the top
 * of the phone menu. On a wide screen the same lives in the top bar.
 */
const CompanyCard = ({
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
  const company = nameIn(session.organizationName, language);
  if (!session.signedIn) return null;
  return (
    <div className="mb-4 flex flex-col gap-0.5 rounded-xl bg-muted px-3 py-2.5">
      {company === undefined ? null : (
        <span className="truncate text-sm font-semibold text-foreground">{company}</span>
      )}
      <a
        className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
        href={`/api/auth/organisations?lang=${language}&returnTo=${encodeURIComponent(pathname)}`}
      >
        {t('admin.shell.switchOrganisation')}
      </a>
    </div>
  );
};

/**
 * The product's own logo, on a light tile so the maroon mark is never set on the maroon rail.
 */
const Brand = (collapsed: boolean): ReactNode => (
  <a
    href="/"
    aria-label="Munaxa Work"
    className={`work-logo-tile inline-flex items-center rounded-xl shadow-sm ${collapsed ? 'p-1.5' : 'px-3 py-2'}`}
  >
    <ProductLogo variant={collapsed ? 'symbol' : 'horizontal'} height={collapsed ? 24 : 22} />
  </a>
);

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

/** The rail's groups again, for the "go to a screen" search: same names, same filter. */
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

/** The phone menu: the same dark rail, opened over the page. */
const Drawer = ({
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
  <NavigationDrawer label={t('admin.shell.navigation')} brand={Brand(false)} className={RAIL}>
    <CompanyCard t={t} session={session} pathname={pathname} language={language} />
    <SidebarNav groups={groups} label={t('admin.shell.mainNavigation')} collapsed={false} />
  </NavigationDrawer>
);

/**
 * The top bar: where the reader is, the "go to a screen" search, and the clock, language and
 * account on the far side. It stays at the top while the page scrolls under it.
 */
const WorkTopBar = ({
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
        />
      </div>
    ) : null}
  </TopBar>
);

/**
 * The application shell: the sidebar, the drawer, the language switch and the page.
 *
 * **Every name the rail exposes is translated, `railLabel` included.** The rail is a `navigation`
 * landmark, and `Sidebar` names it `'Workspace'` when nothing says otherwise — which would leave an
 * Arabic reader hearing an English landmark name inside an otherwise Arabic navigation tree. The
 * catalogue has carried `admin.shell.workspace` in both languages all along; this passes it. The
 * prop arrived in `@munaxa/platform` 1.5.0, so the line and the dependency move together: against
 * the 1.3.0 this repository used to pin, the rail was an unnamed `complementary` and the prop did
 * not exist to pass.
 */
export const WorkspaceShell = ({
  children,
  session,
  fallbackLanguage = 'en',
}: {
  readonly children: ReactNode;
  readonly session: ShellSession;
  /** The remembered or company language, used when the address names none. */
  readonly fallbackLanguage?: Language;
}): ReactNode => {
  const pathname = usePathname() ?? '/';
  const requested = useSearchParams()?.get('lang') ?? undefined;
  const language: Language = isLanguage(requested) ? requested : fallbackLanguage;
  const t = translator(language);
  const groups = groupsFor(t, pathname, language, session.grants);

  return (
    <div lang={language} dir={directionOf(language)}>
      <AppShellProvider>
        <AppShell
          skipLinkLabel={t('admin.shell.skipToContent')}
          sidebar={
            <Sidebar
              brand={Brand}
              collapseLabel={t('admin.shell.collapse')}
              expandLabel={t('admin.shell.expand')}
              railLabel={t('admin.shell.workspace')}
              // L-3: the rail's scrolling column is a flex child with the default minimum height,
              // so on a short screen it grew past the rail and the last items were cut off rather
              // than scrolled. A zero minimum lets it shrink and scroll.
              className={`${RAIL} [&_.overflow-y-auto]:min-h-0`}
            >
              <SidebarNav groups={groups} label={t('admin.shell.mainNavigation')} />
            </Sidebar>
          }
          drawer={
            <Drawer
              t={t}
              session={session}
              pathname={pathname}
              language={language}
              groups={groups}
            />
          }
          topBar={
            <WorkTopBar
              t={t}
              session={session}
              pathname={pathname}
              language={language}
              groups={groups}
            />
          }
        >
          <div key={pathname} className="work-page">
            {children}
          </div>
        </AppShell>
      </AppShellProvider>
    </div>
  );
};
