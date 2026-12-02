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
  type NavigationGroup,
} from '@munaxa/ui';

import { UNTITLED_GROUP, isCurrent, navigationFor } from './navigation';
import { navIcon } from './nav-icons';
import { directionOf, isLanguage, translator, type Language, type Translate } from './locale';
import { WorkTopBar, nameIn } from './top-bar';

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

/** Keeps the reader on the same screen and changes only the language. */
const withLanguage = (pathname: string, language: Language): string =>
  `${pathname}?lang=${language}`;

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
