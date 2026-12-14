import { z } from 'zod';

import { ConfigurationError } from './environment.js';

/**
 * What a portal needs from the environment, and nothing more.
 *
 * A separate schema rather than a subset of `environmentSchema`, because that one requires
 * `DATABASE_URL` — and a presentation application that had to be given a database connection
 * string in order to start would be a presentation application somebody eventually connects to
 * the database. The portals reach the product through the API and nothing else.
 *
 * This exists so that the rule confining `process.env` to this package stays absolute. Without
 * it a portal would need either an exception in the lint layer or a raw environment read, and
 * both are how "configuration is validated in one place" stops being true.
 */
/** The sign-in URL, saying it was Munaxa Work that sent the person (M-7). */
export const signInForWork = (value: string): string => {
  const url = new URL(value);
  if (!url.searchParams.has('product')) url.searchParams.set('product', 'work');
  return url.toString();
};

export const portalEnvironmentSchema = z.object({
  /**
   * Set by Next itself: `production` under `next build` and `next start`. The websites read it for
   * their script policy, which allows `eval` only for `next dev`'s hot reload.
   */
  NODE_ENV: z.string().optional(),

  /** Where the product's API lives. A URL, validated, so a typo fails at startup. */
  WORK_API_URL: z.string().url().default('http://127.0.0.1:3000'),

  /**
   * Where Platform's sign-in lives.
   *
   * A portal does not authenticate anybody (ADR-0001); it sends them somewhere that does, and
   * Platform's service sets the session cookie this portal then reads. So the whole of Work's
   * sign-in configuration is one URL, and it is deliberately not a client identifier, a secret or
   * a redirect contract — none of which Work is entitled to hold.
   *
   * Optional, because no such service is deployed yet. Unset, the portal says so plainly instead
   * of offering a button that goes nowhere.
   *
   * Every link to it says which product sent the person (`product=work`, walkthrough M-7), so
   * Identity's page is titled "Munaxa Work" and remembers the organisation. Added here, once, so
   * no sign-in, sign-out or refresh link can leave it out.
   */
  PLATFORM_SIGN_IN_URL: z.string().url().transform(signInForWork).optional(),

  /**
   * The origin browsers use for this portal, such as `https://work.example.com`.
   *
   * Behind the load balancer TLS ends before the portal, so neither a request's `Host` nor its
   * protocol is the portal's own word; every redirect it builds starts from this instead (security
   * review L5). Only a bare `http(s)` origin is accepted: no path, query, fragment or credentials,
   * so a typo fails at startup rather than sending people somewhere else. Optional for local runs,
   * where the portal falls back to a strictly checked `Host`.
   */
  WORK_PUBLIC_ORIGIN: z
    .string()
    .trim()
    .optional()
    .transform((value, context) => {
      if (value === undefined || value === '') return undefined;
      const origin = bareOrigin(value);

      if (origin === undefined) {
        context.addIssue({ code: 'custom', message: 'must be a bare http(s) origin' });
        return z.NEVER;
      }
      return origin;
    }),

  /**
   * The Munaxa Work Android app's signing keys (SHA-256 fingerprints, comma separated) and its
   * package, for the App Link statement at `/.well-known/assetlinks.json`. Raw text here; the
   * admin's `androidAppLinkConfig` keeps only well-formed values. Unset, nothing is published.
   */
  WORK_MOBILE_ANDROID_SHA256: z.string().optional(),
  WORK_MOBILE_ANDROID_PACKAGE: z.string().optional(),
});

const isBare = (url: URL, value: string): boolean =>
  ['https:', 'http:'].includes(url.protocol) &&
  `${url.username}${url.password}${url.search}${url.hash}` === '' &&
  url.pathname === '/' &&
  !/[?#]/.test(value);

/** `scheme://host[:port]` with nothing after it, normalized, or undefined. */
const bareOrigin = (value: string): string | undefined => {
  try {
    const url = new URL(value);

    return isBare(url, value) ? url.origin : undefined;
  } catch {
    return undefined;
  }
};

export type PortalEnvironment = z.infer<typeof portalEnvironmentSchema>;

export const loadPortalEnvironment = (
  source: Record<string, string | undefined>,
): PortalEnvironment => {
  const result = portalEnvironmentSchema.safeParse(source);

  if (!result.success) {
    throw new ConfigurationError(
      result.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`),
    );
  }
  return Object.freeze(result.data);
};

/**
 * Reads and validates the real process environment for a portal.
 *
 * One of the two expressions in Munaxa Work that touch `process.env`; every portal calls this
 * instead of reading it directly, so the lint rule stays absolute rather than carrying an
 * exception.
 */
export const loadPortalProcessEnvironment = (): PortalEnvironment =>
  loadPortalEnvironment(process.env);
