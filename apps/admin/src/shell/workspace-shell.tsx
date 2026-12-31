'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { AppShell, AppShellProvider, NavigationDrawer, ProductLogo, Sidebar } from '@munaxa/ui';

import {
  UNTITLED_GROUP,
  currentKey,
  hrefIn,
  labelOf,
  navigationFor,
  type Location,
  type NavigationDestination,
} from './navigation';
import { directionOf, isLanguage, translator, type Language, type Translate } from './locale';
import { offersOrganisationSwitch, type RailCounts, type ShellSession } from './shell-session';
import { IdNamer } from './id-namer';
import { PendingPage } from './navigation-pending';
import { OnThisPage } from './on-this-page';
import { PageTrail, WorkTopBar, nameIn } from './top-bar';
import { ColumnResize } from './column-resize';
import { UiIcon } from './ui-icons';
import { WorkNav, type RailGroup, type RailItem, type RailLabels } from './work-nav';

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
 * **Every link is a plain anchor.** The rail (`work-nav.tsx`, which since the 6 Dec 2026 menu
 * draws the two levels the platform's `SidebarNav` cannot) uses `<a>`, as `SidebarNav` did. Two
 * reasons, and the second is the one that decided it: every screen here is server-rendered with
 * `cache: 'no-store'`, so a client-side transition would fetch the same page from the same server
 * and save a document parse; and `next/link` is a default export named `Link`, which this
 * workspace's naming rule refuses — a rule is changed by an ADR, never worked around, and a soft
 * navigation is not worth an ADR. The rail's anchors carry `data-soft-link`, so `SoftLinks`
 * (mounted once in the layout) asks the router for the screen instead of reloading the document:
 * the menu stays on screen between screens rather than being drawn again from nothing.
 *
 * **It offers no control that does nothing.** The search field finds people (by name, employee
 * number or email, through the API's own searches) and screens; there is no notification bell,
 * because it has no endpoint. The account menu says who is signed in and for which company, and
 * offers switching company, two-step sign-in and signing out (H-3), because all of them are real.
 *
 * **The menu is the person's own.** It lists only the screens the person's Work permissions open
 * (`navigationFor`); a screen they would only be refused from is left out. That is a courtesy, not
 * the check: the API refuses the same requests whether or not the menu showed the way.
 */

export type { ShellSession } from './shell-session';

const countOf = (
  entry: NavigationDestination,
  counts: RailCounts | undefined,
): number | undefined => (entry.badge === undefined ? undefined : counts?.[entry.badge]);

const railItem = (
  entry: NavigationDestination,
  context: {
    readonly t: Translate;
    readonly language: Language;
    readonly current: string | undefined;
    readonly counts: RailCounts | undefined;
  },
): RailItem => {
  const badge = countOf(entry, context.counts);
  return {
    key: entry.key,
    href: hrefIn(entry.href, context.language),
    label: context.t(labelOf(entry)),
    current: entry.key === context.current,
    ...(entry.setup === true ? { setup: true } : {}),
    ...(badge === undefined ? {} : { badge }),
    ...(entry.children === undefined
      ? {}
      : { children: entry.children.map((child) => railItem(child, context)) }),
  };
};

/** The rail's groups for this person, this screen and this language, Home first. */
export const railGroupsFor = (
  t: Translate,
  where: Location,
  language: Language,
  session: Pick<ShellSession, 'grants' | 'counts'>,
): RailGroup[] => {
  const sections = navigationFor(session.grants);
  const current = currentKey(sections, where);
  const context = { t, language, current, counts: session.counts };
  const groups: RailGroup[] = sections.map((section) => ({
    key: section.key,
    ...(section.key === UNTITLED_GROUP ? {} : { title: t(`admin.group.${section.key}`) }),
    items: section.destinations.map((entry) => railItem(entry, context)),
  }));

  // Home leads the rail for everybody: it needs no permission, and it is where the brand goes too.
  const home: RailItem = {
    key: 'home',
    href: hrefIn('/', language),
    label: t('admin.nav.home'),
    current: where.pathname === '/',
  };
  const first = groups[0];
  if (first?.key === UNTITLED_GROUP) {
    return [{ ...first, items: [home, ...first.items] }, ...groups.slice(1)];
  }
  return [{ key: UNTITLED_GROUP, items: [home] }, ...groups];
};

/** The `#section` of the address, kept up to date as the reader follows in-page links. */
const useHash = (pathname: string): string | undefined => {
  const [hash, setHash] = useState<string | undefined>(undefined);
  useEffect(() => {
    const read = (): void => {
      setHash(window.location.hash.slice(1) || undefined);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => {
      window.removeEventListener('hashchange', read);
    };
  }, [pathname]);
  return hash;
};

const railLabels = (t: Translate): RailLabels => ({
  navigation: t('admin.shell.mainNavigation'),
  open: t('admin.shell.openFolder'),
  setup: t('admin.shell.setupScreen'),
});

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
      {offersOrganisationSwitch(session) ? (
        <a
          className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
          href={`/api/auth/organisations?lang=${language}&returnTo=${encodeURIComponent(pathname)}`}
        >
          {t('admin.shell.switchOrganisation')}
        </a>
      ) : null}
    </div>
  );
};

/**
 * The product's own logo, in white on the maroon rail (owner, 10 Dec 2026).
 */
const brandFor =
  (badge: string) =>
  (collapsed: boolean): ReactNode => (
    <span className="flex items-center gap-2">
      <a
        href="/"
        aria-label="Munaxa Work"
        className={`work-logo-tile inline-flex items-center rounded-xl ${collapsed ? 'p-1.5' : 'px-3 py-2'}`}
      >
        <ProductLogo variant={collapsed ? 'symbol' : 'horizontal'} height={collapsed ? 24 : 22} />
      </a>
      {collapsed ? null : (
        <span className="work-admin-badge rounded-lg px-2 py-1 text-xs font-bold">{badge}</span>
      )}
    </span>
  );

/** The foot of the rail (10 Dec 2026 mockups): the way to another organisation. */
const RailFooter = ({
  t,
  pathname,
  language,
}: {
  readonly t: Translate;
  readonly pathname: string;
  readonly language: Language;
}): ReactNode => (
  <a
    href={`/api/auth/organisations?lang=${language}&returnTo=${encodeURIComponent(pathname)}`}
    className="mt-2 flex items-center gap-3 border-t border-border px-3 pt-3 pb-1 text-sm text-muted-foreground hover:text-foreground"
  >
    <UiIcon name="switch" size={18} />
    {t('admin.shell.switchOrganisation')}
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
  readonly groups: RailGroup[];
}): ReactNode => (
  <NavigationDrawer
    label={t('admin.shell.navigation')}
    brand={brandFor(t('admin.shell.adminBadge'))(false)}
    className={RAIL}
  >
    <CompanyCard t={t} session={session} pathname={pathname} language={language} />
    <WorkNav groups={groups} labels={railLabels(t)} collapsed={false} />
  </NavigationDrawer>
);

/**
 * The rail. L-3: its scrolling column is a flex child with the default minimum height, so on a
 * short screen it grew past the rail and the last items were cut off rather than scrolled. A zero
 * minimum lets it shrink and scroll.
 */
const Rail = ({
  t,
  groups,
  footer,
}: {
  readonly t: Translate;
  readonly groups: RailGroup[];
  readonly footer: ReactNode;
}): ReactNode => (
  <Sidebar
    brand={brandFor(t('admin.shell.adminBadge'))}
    footer={footer}
    collapseLabel={t('admin.shell.collapse')}
    expandLabel={t('admin.shell.expand')}
    railLabel={t('admin.shell.workspace')}
    className={`${RAIL} [&_.overflow-y-auto]:min-h-0`}
  >
    <WorkNav groups={groups} labels={railLabels(t)} />
  </Sidebar>
);

/** Only for a signed-in person with another organisation to switch to (owner, 31 Dec 2026). */
const railFooter = (
  t: Translate,
  session: ShellSession,
  pathname: string,
  language: Language,
): ReactNode =>
  session.signedIn && offersOrganisationSwitch(session) ? (
    <RailFooter t={t} pathname={pathname} language={language} />
  ) : null;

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
  const parameters = useSearchParams();
  const requested = parameters?.get('lang') ?? undefined;
  const language: Language = isLanguage(requested) ? requested : fallbackLanguage;
  const t = translator(language);
  const hash = useHash(pathname);
  const where: Location = { pathname, view: parameters?.get('view') ?? undefined, hash };
  const groups = railGroupsFor(t, where, language, session);
  const footer = railFooter(t, session, pathname, language);

  return (
    <div lang={language} dir={directionOf(language)}>
      <AppShellProvider>
        <AppShell
          skipLinkLabel={t('admin.shell.skipToContent')}
          sidebar={<Rail t={t} groups={groups} footer={footer} />}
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
          <PageTrail t={t} groups={groups} language={language} />
          <PendingPage
            where={`${pathname}?${String(parameters)}`}
            pageKey={pathname}
            label={t('admin.shell.openingPage')}
          >
            {children}
          </PendingPage>
          <OnThisPage pathname={pathname} label={t('admin.shell.onThisPage')} />
          <IdNamer pathname={pathname} language={language} />
          <ColumnResize pathname={pathname} />
        </AppShell>
      </AppShellProvider>
    </div>
  );
};
