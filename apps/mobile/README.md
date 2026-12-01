# Munaxa Work — mobile

The Munaxa Work app for employees and managers, for Android and iPhone from one Flutter codebase.
Specified in
[`20A_PHASE_19.1_MOBILE_APPLICATIONS.md`](../../work%20prompts/20A_PHASE_19.1_MOBILE_APPLICATIONS.md).

```bash
flutter pub get
flutter analyze
flutter test
flutter build apk --release -PmunaxaTestingSigning=true   # the Testing APK
```

Written and tested against Flutter 3.50.1 (Dart 3.14), the version CI pins. This application is
**not** part of the pnpm workspace and is not built by `turbo`: it has its own toolchain, its own
CI job (`Mobile` in `ci.yml`) and its own publish workflow (`mobile-testing-apk.yml`).

## What it does

| Tab        | For whom             | API                                                           |
| ---------- | -------------------- | ------------------------------------------------------------- |
| Home       | everyone             | clock in and out, today's shift, shortcuts, my requests       |
| Attendance | everyone (from Home) | `GET /me/attendance`, a week at a time, read only             |
| Leave      | everyone             | `me/leave/*`: balances, ask for leave, cancel a waiting one   |
| Pay        | everyone             | `me/payroll/payslips`: kept out of screenshots (FLAG_SECURE)  |
| Team       | managers only        | `my-team/leave/*`: approve or decline, who is off soon        |
| Me         | everyone             | profile, language, recovery codes, app lock, sign out         |

No business logic: the same `/api/v1` routes and permission checks as the web portals. Amounts are
shown exactly as the API computed them. Arabic and English, right to left and left to right;
"Munaxa" stays in Latin letters in Arabic.

## Sign-in

Sign in with Munaxa (Identity's native sign-in, ADR-0004): the system browser opens Identity's
page with PKCE S256, and Identity returns to the https App Link
`https://<work host>/app/signed-in`. The app checks the exact address, the `state` and the `iss`
(RFC 9207) before it exchanges the code. The password and the two-step code never pass through
the app.

- The access token lives only in memory. The refresh token (rotated on every use) is in the
  Android Keystore / iOS Keychain; refreshes are single-flight and the rotated token is written
  before it is used.
- Sign out forgets everything on the phone first, then revokes at Identity.
- Optional fingerprint or face sign-in (`local_auth`, biometrics only), turned on in Me after a
  normal sign-in. It opens the session this phone already holds; asked again after five minutes
  away. "Sign in with my password instead" signs the phone out.
- Backups and device transfer are off (`allowBackup=false`, `data_extraction_rules.xml`).

For the App Link to open the app, the Work host must vouch for the APK's signing key. Work admin
answers `/.well-known/assetlinks.json` from `WORK_MOBILE_ANDROID_SHA256` (and optionally
`WORK_MOBILE_ANDROID_PACKAGE`), and `/app/signed-in` shows an "Open Munaxa Work" button when a
browser displays the return link instead of handing it over. Identity must list the client:
`IDENTITY_NATIVE_SIGN_IN=enabled` and `work-mobile` with that redirect URI.

## Clocking in without a connection

A tap with no connection is kept in the keystore with the time it was tapped, shown as "waiting to
be sent", and sent in order when the app is next online, marked `capturedOffline`. Each punch has
its own key, so a retry is recorded once. The server keeps its own receipt time and the tenant's
skew rule decides which time counts (AD-005). Unsent punches are dropped on sign-out.

## Signing

- **Testing:** `-PmunaxaTestingSigning=true` signs with the committed key in
  `android/testing-signing/` (see `docs/testing_signing.md`). Its SHA-256 is what Testing's
  `assetlinks.json` names, and CI fails if a built APK carries any other signer
  (`tooling/mobile/check-apk-signer.mjs`). It is public on purpose: it only identifies Testing
  builds.
- **Store and production:** the owner's upload key, from `android/key.properties` (gitignored) or
  the `MUNAXA_ANDROID_*` environment variables, and `-PmunaxaWorkHost=<production Work host>` with
  `--dart-define=MUNAXA_WORK_ORIGIN=https://<host>` and `--dart-define=MUNAXA_IDENTITY_ISSUER=...`.
- Without either, a release build is unsigned and cannot be installed or uploaded by mistake.

## Testing builds

Every push to main that changes this app runs `mobile-testing-apk.yml`, which tests, builds,
checks the signer and publishes a GitHub pre-release `work-mobile-testing-1.0.<run>` with the
APK attached.

## Review pictures

`test/screens/screenshots_test.dart` renders the main screens with the real fonts, in English and
Arabic. It is skipped in normal runs:

```bash
flutter test --update-goldens --tags screenshots --run-skipped test/screens
```

## Not yet

- iPhone: the Dart code is shared and ready. The iOS host project (`flutter create --platforms
  ios`), an Associated Domains entitlement and an `apple-app-site-association` route beside
  `assetlinks.json` are added with TestFlight, which needs an Apple Developer account. Its Xcode
  file names need a naming rule of their own (an ADR, like ADR-0031 for Android).
- Hijri dates, switching company inside the app, and push notifications.
