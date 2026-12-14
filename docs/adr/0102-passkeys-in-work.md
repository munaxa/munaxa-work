# ADR-0102 — Passkeys in Munaxa Work: the company's sign-in setting, the app and the websites

**Status** Accepted by implementation
**Date** 2026-12-14
**Author** Munaxa Work engineering
**Approval** Owner: "Ok build that" and "Yes, all four rules" (14 Dec 2026). Identity side: Identity
ADR-0018.

## Decision

Passkeys live in Munaxa Identity (ADR-0018). Work adds the parts people see:

1. **Settings > Sign-in and passkeys** (admin website, `/sign-in`), for whoever manages memberships
   (`identity.membership.manage`). Three choices: everyone keeps their password (default); admins
   and HR sign in with a passkey only; everyone who has a passkey signs in with it only. The page
   shows how many people have a passkey, and a link to the admin's own passkeys. The API proxies
   Identity's organisation route `sign-in` (`GET`/`PUT /api/v1/identity/sign-in-rule`); a change
   needs a recent sign-in, as Identity asks.
2. **Passkeys** in the account menu of the admin website, `/me` and `/team`. It opens Identity's
   passkeys page, which Identity moves to its own address (the passkey belongs to Identity's host).
3. **The Android app** signs in with a passkey through Android's Credential Manager
   (`androidx.credentials` 1.5.0, `PasskeyChannel` in MainActivity): Identity's challenge goes to
   the phone as JSON and the phone's signed answer goes back unchanged. Me > Passkeys lists, adds
   and removes them (Remove asks first), and "Confirm it is you" comes first when the sign-in is
   older than a few minutes. After a sign-in with the password, the app offers a passkey once;
   "Not now" asks again in 30 days, and nobody who has one is asked (owner rule 4).
4. **The iPhone app** cannot ask iOS for a passkey without Apple's Associated Domains, which need an
   Apple developer account Munaxa does not have yet. Me > Passkeys opens the web page instead. The
   sign-in button is shown on iPhone only where Microsoft or Google sign-in is
   (`MUNAXA_IOS_COMPANY_SIGN_IN`), because the browser can only hand a sign-in back to the app
   through a Universal Link.

## Reason

The owner asked for passkeys on the websites and both apps, with the password kept by default and a
company setting that can switch it off once people have a passkey.

## Consequences

- An iPhone app user in a company that switched passwords off cannot sign in to the app until the
  Apple account and Universal Links are in place; they can still sign in on the websites with a
  passkey. Until then, companies with iPhone users should keep "everyone keeps their password" or
  "admins and HR only".
- Android verifies the app by the signing key's fingerprint, which Identity publishes in
  `/.well-known/assetlinks.json` (`IDENTITY_PASSKEY_ANDROID_APPS`). A build signed with another key
  (a local debug build) cannot use passkeys.
- Firefox does not support related origins, so a passkey made on Identity's address works on the Work
  website in Chrome, Edge and Safari; in Firefox people use their password, unless their company
  switched it off.

## Alternatives considered

- A Flutter passkey package. Rejected: the ones available either need a newer Dart than the app's
  floor or wrap the same Android API in their own models; passing Identity's JSON straight to
  Credential Manager is less code to trust.
- Passkeys inside the iPhone app now. Not possible without the Apple developer account.
