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

import { isCurrent, navigationFor } from './navigation';
import {
  directionOf,
  isLanguage,
  otherThan,
  translator,
  type Language,
  type Translate,
} from './locale';
import { SignOutButton } from './sign-out-button';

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
 * **It offers no control that does nothing.** There is no search box and no notification bell:
 * search has no endpoint and notifications are not delivered to this portal. The header says who is
 * signed in and for which company, and offers signing out (H-3), because all three are real.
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
): NavigationGroup[] =>
  navigationFor(grants).map((section) => ({
    id: section.key,
    title: t(`admin.group.${section.key}`),
    items: section.destinations.map((entry) => ({
      id: entry.key,
      href: withLanguage(entry.href, language),
      label: t(`admin.nav.${entry.key}`),
      active: isCurrent(entry, pathname),
    })),
  }));

const Brand = (collapsed: boolean): ReactNode => (
  <a href="/" aria-label="Munaxa Work">
    <ProductLogo variant={collapsed ? 'symbol' : 'horizontal'} height={collapsed ? 24 : 26} />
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

/** Who is signed in and for which company (H-3), shown beside the language switch. */
const Identity = ({
  t,
  session,
  language,
}: {
  readonly t: Translate;
  readonly session: ShellSession;
  readonly language: Language;
}): ReactNode => {
  const person = nameIn(session.displayName, language);
  const company = nameIn(session.organizationName, language);
  if (!session.signedIn || (person === undefined && company === undefined)) return null;
  return (
    <p className="hidden flex-col text-end text-xs leading-tight sm:flex">
      {person === undefined ? null : (
        <span className="font-medium text-foreground">
          <span className="sr-only">{t('admin.shell.signedInAs')} </span>
          {person}
        </span>
      )}
      {company === undefined ? null : <span className="text-muted-foreground">{company}</span>}
    </p>
  );
};

/** The top bar's right-hand side: the person, the language switch, and signing out. */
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
}): ReactNode => (
  <div className="flex items-center gap-2">
    <Identity t={t} session={session} language={language} />
    <LanguageSwitch
      pathname={pathname}
      language={language}
      label={t('admin.shell.language')}
      target={t(otherThan(language) === 'ar' ? 'admin.shell.arabic' : 'admin.shell.english')}
    />
    {session.signedIn ? (
      // Identity's organisation switcher (Identity ADR-0010), on this same origin.
      <a
        className="text-sm underline underline-offset-4"
        href={`/api/auth/organisations?lang=${language}&returnTo=${encodeURIComponent(pathname)}`}
      >
        {t('admin.shell.switchOrganisation')}
      </a>
    ) : null}
    {session.signedIn ? (
      <SignOutButton label={t('admin.shell.signOut')} destination={session.signOutDestination} />
    ) : null}
  </div>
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
              className="[&_.overflow-y-auto]:min-h-0"
            >
              <SidebarNav groups={groups} label={t('admin.shell.mainNavigation')} />
            </Sidebar>
          }
          drawer={
            <NavigationDrawer label={t('admin.shell.navigation')} brand={Brand(false)}>
              <SidebarNav
                groups={groups}
                label={t('admin.shell.mainNavigation')}
                collapsed={false}
              />
            </NavigationDrawer>
          }
          topBar={
            <TopBar
              sticky
              actions={
                <HeaderActions t={t} session={session} pathname={pathname} language={language} />
              }
            >
              <SidebarTrigger label={t('admin.shell.openNavigation')} />
            </TopBar>
          }
        >
          {children}
        </AppShell>
      </AppShellProvider>
    </div>
  );
};
