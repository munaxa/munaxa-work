import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { BrandProvider, brandIcons, brandOpenGraphImage, productBrands } from '@munaxa/ui';
import { loadPortalProcessEnvironment } from '@work/config';

import {
  LANGUAGE_HEADER,
  LANGUAGE_SOURCE_HEADER,
  PATH_HEADER,
  chooseLanguage,
} from '../shell/language-choice';
import { directionOf, isLanguage, type Language } from '../shell/locale';
import { isSignedIn } from '../shell/platform-session';
import { loadRailCounts } from '../shell/rail-counts';
import { loadSessionProfile, portalLanguageOf } from '../shell/session-profile';
import { WorkspaceShell, type ShellSession } from '../shell/workspace-shell';

import './globals.css';
import { SessionKeepAlive } from '../shell/session-keep-alive';
import { ensureUsualSetup } from '../shell/usual-setup';
import { PLATFORM_SESSION_COOKIE, accessTokenIssuedAt } from '../shell/session-continuity';
import { SoftLinks } from '../shell/soft-links';

const brand = productBrands.work;
const DESCRIPTION = 'Enterprise HR administration.';

/**
 * What a browser shows for this surface.
 *
 * Read from the brand registry rather than typed out. Every value here — the icon, the share
 * image, the application name, the colour the browser paints its chrome — is product identity,
 * and product identity has one source. Three Munaxa products open in one window are otherwise
 * three identical tabs, and the tab icon is the only thing distinguishing them at that size.
 *
 * The title says which surface of Work this is; the brand says which product it belongs to.
 * `%s · Munaxa Work` puts the product last, where a truncated tab still reads as the screen.
 */
export const metadata: Metadata = {
  title: { default: 'Munaxa Work — Administration', template: `%s · ${brand.name}` },
  description: DESCRIPTION,
  applicationName: brand.name,
  icons: brandIcons(brand),
  openGraph: {
    type: 'website',
    siteName: brand.name,
    title: 'Munaxa Work — Administration',
    description: DESCRIPTION,
    images: [brandOpenGraphImage(brand)],
  },
  twitter: { card: 'summary_large_image', images: [brandOpenGraphImage(brand).url] },
};

/**
 * Every screen in this portal is rendered per request, and none is prerendered at build time.
 *
 * Two independent reasons, and either alone would decide it.
 *
 * **What is on these pages is one tenant's live data.** Every read goes out with `cache: 'no-store'`
 * because a cached page of somebody's personal file is a page of personal data sitting somewhere
 * nobody chose — and a page *prerendered at build time* is that, committed into the deployment
 * artefact. Nothing here is publishable, so nothing here is static.
 *
 * **The reader's language is `?lang=`.** The shell reads it to choose the navigation's language and
 * the document's direction, which a statically prerendered route cannot do: `useSearchParams()`
 * bails out of prerendering unless it is behind a Suspense boundary, and a boundary here would mean
 * shipping the frame in the reference language and correcting it after hydration — an Arabic reader
 * watching the page flip. Rendering per request is the honest version.
 */
export const dynamic = 'force-dynamic';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  /*
   * The burgundy, and the one place in this application a raw hex is right: the browser paints
   * the address bar and the task-switcher card before a stylesheet exists to read `--primary`
   * from. It comes from the registry, which reads the theme, so it is still one value.
   */
  themeColor: brand.color,
};

/**
 * The document shell.
 *
 * `lang` and `dir` on `<html>` follow the page's language (M-3): the middleware reads it from
 * `?lang=` or from the language this browser remembered, and passes it here in a request header,
 * because a layout in the App Router cannot see the query string. Screen readers announce the
 * document's language from `<html>`, so an Arabic page must not say `lang="en"` there.
 *
 * The first time a signed-in person arrives with no language chosen anywhere, the person's own
 * language preference, or else the company's default language, decides it once, through the same
 * language route a reader's own switch uses, so the choice is then remembered in this browser.
 *
 * The header (name, company, sign-out) and the menu (only what the person can open) are read here
 * once, from `GET /session/me`, and handed to the client frame as plain values. No token reaches
 * the browser: the frame is told a name and a list of permission names, nothing else.
 *
 * `BrandProvider` declares the product once, beside the theme `globals.css` imports. Every
 * `ProductLogo` below reads it rather than being handed a file, so this application cannot show the
 * School or Docs mark.
 */
const shellSession = async (): Promise<{
  readonly session: ShellSession;
  readonly configured: Language | undefined;
}> => {
  const signInUrl = loadPortalProcessEnvironment().PLATFORM_SIGN_IN_URL;
  const base = { signOutDestination: signInUrl ?? '/' };
  if (!(await isSignedIn()))
    return { session: { ...base, signedIn: false }, configured: undefined };

  const answer = await loadSessionProfile();
  if (answer.kind !== 'ok') return { session: { ...base, signedIn: true }, configured: undefined };
  const { profile } = answer;
  await ensureUsualSetup(profile);
  const counts = await loadRailCounts(profile.grants, new Date().toISOString().slice(0, 10));
  return {
    session: {
      ...base,
      signedIn: true,
      grants: profile.grants,
      counts,
      ...(profile.displayName === undefined ? {} : { displayName: profile.displayName }),
      ...(profile.organizationName === undefined
        ? {}
        : { organizationName: profile.organizationName }),
      ...(typeof profile.severalOrganisations === 'boolean'
        ? { severalOrganisations: profile.severalOrganisations }
        : {}),
    },
    configured:
      portalLanguageOf(profile.preferredLanguage) ?? portalLanguageOf(profile.tenantLanguage),
  };
};

const RootLayout = async ({ children }: { readonly children: ReactNode }): Promise<ReactNode> => {
  const requestHeaders = await headers();
  const named = requestHeaders.get(LANGUAGE_HEADER) ?? undefined;
  const source = requestHeaders.get(LANGUAGE_SOURCE_HEADER);
  const { session, configured } = await shellSession();

  if (source === 'none' && configured === 'ar') {
    redirect(chooseLanguage('ar', requestHeaders.get(PATH_HEADER) ?? '/'));
  }
  const language: Language = isLanguage(named) ? named : 'en';
  // When Identity last renewed the session, so the keep-alive renews before its idle limit.
  const token = (await cookies()).get(PLATFORM_SESSION_COOKIE)?.value;
  const renewedAt = token === undefined ? undefined : accessTokenIssuedAt(token);

  return (
    <html lang={language} dir={directionOf(language)}>
      <body className="bg-background text-foreground">
        <SoftLinks />
        <BrandProvider product="work">
          <WorkspaceShell session={session} fallbackLanguage={language}>
            {children}
          </WorkspaceShell>
          {session.signedIn ? (
            <SessionKeepAlive {...(renewedAt === undefined ? {} : { renewedAt })} />
          ) : null}
        </BrandProvider>
      </body>
    </html>
  );
};

export default RootLayout;
