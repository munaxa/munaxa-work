/**
 * Session continuity for a self-service portal: when to renew Identity's session, and where to
 * come back to afterwards.
 *
 * The same rules as the administration portal's (`apps/admin/src/shell/session-continuity.ts`),
 * restated for a portal served under a base path. The access token is Identity's `__Host-`
 * cookie: HTTP-only, so the browser never hands it to script, and host-only, so this portal must be
 * served on the same host as Identity's `/api/auth/*`, which is why it lives under a path of the
 * Work host rather than on a host of its own.
 *
 * Nothing here decides access. An unreadable or expired token is passed on and the API judges it;
 * the portal only avoids sending a reader to a page that would certainly answer 401.
 */

export const PLATFORM_SESSION_COOKIE = '__Host-mx_session';
/** The organisation chosen in the administration portal, honoured here when present. */
export const TENANT_SELECTION_COOKIE = '__Host-munaxa_work_tenant';
export const TENANT_HEADER = 'x-munaxa-tenant';
export const REFRESH_ATTEMPT_COOKIE = 'munaxa_work_portal_refresh_attempt';
export const REFRESH_ATTEMPT_SECONDS = 60;
/** Identity's refresh, on this host's root, never under the portal's base path. */
export const IDENTITY_REFRESH_PATH = '/api/auth/refresh';
/** Identity's sign-out, on this host's root. A POST, so a link cannot sign anybody out. */
export const IDENTITY_LOGOUT_PATH = '/api/auth/logout';

/**
 * Identity's organisation switcher (Identity ADR-0010): one account can belong to several
 * organisations, and this page moves the session to another, then back to `returnTo`. A link, not a
 * form: the page itself asks, one button per organisation, and its POST is Identity's own.
 */
export const organisationSwitchHref = (language: string, returnTo: string): string =>
  `/api/auth/organisations?lang=${encodeURIComponent(language)}&returnTo=${encodeURIComponent(returnTo)}`;
/** Identity's "Recovery codes" page, in Work's colours, back to `returnTo` afterwards. */
export const recoveryCodesHref = (language: string, returnTo: string): string =>
  `/api/auth/mfa/recovery-codes?lang=${encodeURIComponent(language)}&product=work&returnTo=${encodeURIComponent(returnTo)}`;
export const passkeysHref = (language: string): string =>
  `/api/auth/passkeys?lang=${encodeURIComponent(language)}&product=work`;
export const REFRESH_PAGE = '/session/refresh';
const EXPIRY_MARGIN_MS = 30_000;

export const PORTAL_COOKIE = {
  httpOnly: true,
  secure: true,
  sameSite: 'lax',
  path: '/',
} as const;

const TENANT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isTenantId = (value: string | undefined): value is string =>
  value !== undefined && TENANT_ID.test(value.trim());

const hasControlCharacter = (value: string): boolean =>
  [...value].some((character) => {
    const code = character.charCodeAt(0);

    return code < 0x20 || code === 0x7f;
  });

/**
 * A return path that can only lead back into this portal.
 *
 * It must start with the base path, so an attacker's `returnTo=//evil.example` or
 * `returnTo=/api/auth/...` lands on the portal's home instead.
 */
export const safeReturnTo = (requested: string | undefined, basePath: string): string => {
  const home = `${basePath}/`;

  if (
    requested === undefined ||
    requested.startsWith('//') ||
    requested.includes('\\') ||
    hasControlCharacter(requested)
  ) {
    return home;
  }
  return requested === basePath || requested.startsWith(home) ? requested : home;
};

/** One numeric claim of the access token, in milliseconds; read as a hint, never verified. */
const claimMs = (token: string, name: 'exp' | 'iat'): number | undefined => {
  const payload = token.split('.')[1];

  if (payload === undefined || payload === '') return undefined;
  try {
    const claims: unknown = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
    const value =
      typeof claims === 'object' && claims !== null
        ? (claims as Readonly<Record<string, unknown>>)[name]
        : undefined;

    return typeof value === 'number' && Number.isFinite(value) ? value * 1_000 : undefined;
  } catch {
    return undefined;
  }
};

const expiresAt = (token: string): number | undefined => claimMs(token, 'exp');

/** When Identity last renewed the session, for the keep-alive's clock (owner ask 7 Dec 2026). */
export const accessTokenIssuedAt = (token: string): number | undefined => claimMs(token, 'iat');

export const isUsable = (token: string | undefined, nowMs: number): boolean => {
  if (token === undefined || token.trim() === '') return false;
  const expiry = expiresAt(token);

  return expiry === undefined || expiry - EXPIRY_MARGIN_MS > nowMs;
};

export interface SessionRequest {
  readonly method: string;
  /** The path inside the portal, without its base path. */
  readonly pathname: string;
  readonly search: string;
  readonly basePath: string;
  readonly accessToken: string | undefined;
  readonly attempted: boolean;
  readonly nowMs: number;
}

export type SessionDecision =
  | { readonly kind: 'pass'; readonly clearAttempt?: true }
  | { readonly kind: 'refresh'; readonly location: string };

/** Renew once per minute at most, and only on a page navigation; everything else passes. */
export const sessionDecision = (request: SessionRequest): SessionDecision => {
  const navigation = request.method === 'GET' || request.method === 'HEAD';
  const page = !request.pathname.startsWith('/session/') && !/\.[a-z0-9]+$/i.test(request.pathname);

  if (!navigation || !page) return { kind: 'pass' };
  if (isUsable(request.accessToken, request.nowMs)) {
    return request.attempted ? { kind: 'pass', clearAttempt: true } : { kind: 'pass' };
  }
  if (request.attempted) return { kind: 'pass' };

  const returnTo = safeReturnTo(
    `${request.basePath}${request.pathname}${request.search}`,
    request.basePath,
  );

  return {
    kind: 'refresh',
    location: `${request.basePath}${REFRESH_PAGE}?returnTo=${encodeURIComponent(returnTo)}`,
  };
};

export interface BrowserEnvironment {
  readonly fetch: (
    input: string,
    init: {
      method: string;
      credentials: 'same-origin';
      headers: Record<string, string>;
      body: string;
    },
  ) => Promise<{ readonly ok: boolean; readonly status: number }>;
  readonly replace: (url: string) => void;
}

/** Renews Identity's session in the browser, then returns; signs in when renewal is refused. */
export const refreshAndReturn = async (
  plan: { readonly returnTo: string; readonly signInUrl: string | undefined },
  environment: BrowserEnvironment,
): Promise<'refreshed' | 'signed-out' | 'unavailable'> => {
  let status = 0;

  try {
    const response = await environment.fetch(IDENTITY_REFRESH_PATH, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });

    status = response.ok ? 200 : response.status;
  } catch {
    status = 0;
  }
  if (status === 200) {
    environment.replace(plan.returnTo);
    return 'refreshed';
  }
  // Owner test 20 Dec 2026: any refusal (a 4xx but rate limiting) goes to sign-in, never to a
  // "signed out" card.
  const refused = status >= 400 && status < 500 && status !== 429;
  if (refused && plan.signInUrl !== undefined) {
    environment.replace(signInLocation(plan.signInUrl, plan.returnTo));
    return 'signed-out';
  }
  environment.replace(plan.returnTo);
  return refused ? 'signed-out' : 'unavailable';
};

export const signInLocation = (signInUrl: string, returnTo: string): string =>
  `${signInUrl}${signInUrl.includes('?') ? '&' : '?'}returnTo=${encodeURIComponent(returnTo)}`;
