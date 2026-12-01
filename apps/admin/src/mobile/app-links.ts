/**
 * What the Munaxa Work mobile app needs from the Work host (Phase 19.1).
 *
 * Sign in with Munaxa returns the system browser to `https://<work host>/app/signed-in`, an https
 * App Link (RFC 8252 §7.2). Android opens the app for that link only when this host vouches for the
 * app's signing key in `/.well-known/assetlinks.json`, so no other app can claim the link and read
 * the authorization code. Both answers are built here from configuration, never from the request.
 */

/** The Android application id. Fixed by the app's build (`com.munaxa.work`). */
export const DEFAULT_ANDROID_PACKAGE = 'com.munaxa.work';

/** A SHA-256 signing-certificate fingerprint, as `keytool` prints it. */
const FINGERPRINT = /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/;
const PACKAGE = /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$/;

export interface AndroidAppLinkConfig {
  readonly packageName: string;
  readonly fingerprints: readonly string[];
}

/**
 * Reads `WORK_MOBILE_ANDROID_SHA256` (fingerprints, comma separated) and the optional
 * `WORK_MOBILE_ANDROID_PACKAGE`. A malformed value is dropped, never published: a wrong entry
 * would vouch for a key nobody meant to trust.
 */
export const androidAppLinkConfig = (env: {
  readonly WORK_MOBILE_ANDROID_SHA256?: string | undefined;
  readonly WORK_MOBILE_ANDROID_PACKAGE?: string | undefined;
}): AndroidAppLinkConfig | undefined => {
  const packageName = (env.WORK_MOBILE_ANDROID_PACKAGE ?? '').trim() || DEFAULT_ANDROID_PACKAGE;
  if (!PACKAGE.test(packageName)) return undefined;
  const fingerprints = (env.WORK_MOBILE_ANDROID_SHA256 ?? '')
    .split(',')
    .map((value) => value.trim().toUpperCase())
    .filter((value) => FINGERPRINT.test(value));
  if (fingerprints.length === 0) return undefined;
  return { packageName, fingerprints: [...new Set(fingerprints)] };
};

/** The Digital Asset Links statement: this site lets that app handle its links. Nothing more. */
export const assetLinks = (config: AndroidAppLinkConfig): readonly unknown[] => [
  {
    relation: ['delegate_permission/common.handle_all_urls'],
    target: {
      namespace: 'android_app',
      package_name: config.packageName,
      sha256_cert_fingerprints: config.fingerprints,
    },
  },
];

/** Only what Identity puts on the return link travels on to the app (RFC 6749 §4.1.2, RFC 9207). */
const RETURN_PARAMETERS = ['code', 'state', 'iss', 'error', 'error_description'] as const;
const MAX_PARAMETER = 2048;

/**
 * The `intent:` address that hands the sign-in return to the app when the browser showed this page
 * instead of opening it. It names the app's package, so Android delivers it to that app or to
 * nothing: never to a browser or to another app.
 */
export const openInAppAddress = (
  host: string,
  search: URLSearchParams,
  packageName: string,
): string => {
  const kept = new URLSearchParams();
  for (const name of RETURN_PARAMETERS) {
    const value = search.get(name);
    if (value !== null && value.length <= MAX_PARAMETER) kept.set(name, value);
  }
  const query = kept.toString();
  return `intent://${host}/app/signed-in${query === '' ? '' : `?${query}`}#Intent;scheme=https;package=${packageName};end`;
};

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * The page shown when the browser did not hand the return link to the app on its own. One button,
 * no script, nothing from another origin; Arabic and English side by side because this page has
 * no language of its own. "Munaxa" stays in Latin letters in both.
 */
export const signedInPage = (openAddress: string | undefined): string => {
  const button =
    openAddress === undefined
      ? ''
      : `<a class="b" href="${escapeHtml(openAddress)}">Open Munaxa Work · افتح Munaxa Work</a>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><meta name="robots" content="noindex">
<title>Munaxa Work</title>
<style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#3b0d22;color:#fff;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:360px;padding:32px 24px;text-align:center}
h1{font-size:22px;margin:0 0 12px}p{color:#e8cfdb;font-size:15px;line-height:1.5;margin:0 0 8px}
.b{display:block;margin-top:24px;padding:16px;border-radius:14px;background:#fff;color:#3b0d22;font-weight:600;text-decoration:none}
</style></head>
<body><main>
<h1>Munaxa Work</h1>
<p>You are signed in. Go back to the Munaxa Work app to continue.</p>
<p dir="rtl" lang="ar">تم تسجيل دخولك. عُد إلى تطبيق Munaxa Work للمتابعة.</p>
${button}
</main></body></html>`;
};
