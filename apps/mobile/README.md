# Munaxa Work — mobile

The Munaxa Work app for employees and managers, for Android and iPhone from one Flutter codebase.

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
| Home       | everyone             | clock card on Munaxa's map, last pay, balances, my requests   |
| Attendance | everyone (from Home) | `GET /me/attendance`, a week at a time, read only             |
| Leave      | everyone             | `me/leave/*`: balances, ask for leave, cancel a waiting one   |
| Pay        | everyone             | `me/payroll/payslips`: kept out of screenshots (FLAG_SECURE)  |
| Team       | managers only        | `my-team/leave/*`: approve or decline, who is off soon        |
| Me         | everyone             | my profile, my letters, password, devices, two-step, settings |

No business logic: the same `/api/v1` routes and permission checks as the web portals. Amounts are
shown exactly as the API computed them. Arabic and English, right to left and left to right;
"Munaxa" stays in Latin letters in Arabic.

## Sign-in

The email and password are typed on the app's own screen and sent once to Identity (Identity
ADR-0012), then the two-step code when the person has turned two-step on. Nothing is kept but the
refresh token.

- **Microsoft or Google**: the email is typed in the app; the system browser opens straight at that
  company's Microsoft or Google page (`login_hint`, `sign_in=company`, Identity ADR-0014), only for
  the password, with PKCE S256. Identity returns to the https App Link
  `https://<work host>/app/signed-in`; the app checks the exact address, the `state` and the `iss`
  (RFC 9207) before it exchanges the code. A company that does not use Microsoft or Google sign-in
  comes back with `company_sign_in_not_offered`, shown in the person's words.
- **Forgot your password?** is the app's own screens: the email, the 8-digit code Identity emails,
  then the new password (`/api/auth/native/password-reset*`). Every session ends, as on the web.
- **Two-step sign-in** is the person's choice (Identity ADR-0014), in Me: turn on (password, then
  the authenticator app's secret and first code, then the recovery codes, shown once), new
  recovery codes, turn off (password and a code). Refused only when the organisation requires it.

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

## Where a punch was made

The clock card shows Munaxa's own map (`maps.munaxa.com`, MapLibre; `--dart-define=MAP_BASE_URL`
for another host) with the live time and the place name read from the map's own labels; no outside
map or geocoding service is called. The phone's location is read only while the app is open: when
Home opens (if already allowed) and at the tap. The first punch shows the phone's own prompt. The
position (latitude, longitude, accuracy) goes with the punch as evidence (`location` on
`POST /me/attendance/events`) and is never shown back by the API. Refusing it, location off on the
phone, or no fix within 6 seconds never stops a punch.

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

## Store publishing (ADR-0101)

Fastlane builds, signs and uploads the app to Google Play and the App Store, with the store text in
English and Arabic and store pictures rendered from the real screens. See
[`docs/store_publishing.md`](docs/store_publishing.md). Nothing goes live from the repository: Play
uploads are drafts and App Store uploads stop at TestFlight.

## Review pictures

`test/screens/screenshots_test.dart` renders the main screens with the real fonts, in English and
Arabic. It is skipped in normal runs:

```bash
flutter test --update-goldens --tags screenshots --run-skipped test/screens
```

## Push notifications (ADR-0089)

Firebase Cloud Messaging. A build gets its Firebase settings from `--dart-define`
(`FIREBASE_API_KEY`, `FIREBASE_APP_ID`, `FIREBASE_MESSAGING_SENDER_ID`, `FIREBASE_PROJECT_ID`);
`mobile-testing-apk.yml` reads them from `config/firebase_testing.json` (Testing Firebase project
`munaxa-work`; public client values, as in google-services.json), and a repository variable
`WORK_FIREBASE_*` replaces a value when set. A local build without them has push off. After sign-in the app asks permission once and registers the phone
(`PUT /api/v1/me/push-device`); sign-out forgets it. A push that arrives while the app is open is
shown at the top; a tapped one opens Team (an approval) or Leave (one's own request).

## iPhone (ADR-0099)

`ios/` is the Xcode host project (bundle ID `com.munaxa.work`). Every push to main that changes this
app also runs `mobile-testing-iphone.yml`, which builds an **unsigned** `.ipa` on a macOS runner and
publishes a pre-release `work-mobile-iphone-testing-1.0.<run>`. Until the Apple Developer account
exists, a tester installs it on their own iPhone with Sideloadly and a free Apple ID (7 days, then
install again). Push notifications and Microsoft or Google sign-in wait for that account (Apple push
key, Associated Domains with an `apple-app-site-association` file); everything else matches Android.

```bash
flutter build ios --release --no-codesign   # on a Mac
```

## Not yet

- Hijri dates, and switching company inside the app. Push on iPhone needs an Apple push key in
  Firebase, added with TestFlight.

## Launcher icon

The app icon (a staff badge on a gold lanyard, picked by the owner on 25 Dec 2026) is drawn in
`@munaxa/platform` (`assets/work/app-icon/`), the single source of truth. To change it, change the
platform, release it, raise `@munaxa/platform` here, then from the repository root:

```sh
node scripts/sync-app-icon.mjs          # copies the platform's PNGs into assets/icon/
python3 apps/mobile/tool/work_icon.py   # writes the Android, iOS and Play listing icons (Pillow)
```

CI's `node scripts/sync-app-icon.mjs --check` fails if `assets/icon/` drifts from the platform.
