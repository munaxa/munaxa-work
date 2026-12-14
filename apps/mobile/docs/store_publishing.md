# Publishing Munaxa Work to Google Play and the App Store

How the app reaches the stores (ADR-0101). Everything is ready in the repository; it starts working
once the store accounts exist and their keys are added as GitHub secrets.

## What runs where

| Piece | Where | What it does |
| ----- | ----- | ------------ |
| `fastlane/Fastfile` | this folder | One lane per step (below). Reads keys from environment variables only. |
| `fastlane/metadata/android/{en-US,ar}` | git | Play title, short and full description, release notes (`changelogs/default.txt`), 512 px icon. |
| `fastlane/metadata/ios/{en-US,ar-SA}` | git | App Store name, subtitle, keywords, description, promotional text, release notes, privacy, support and marketing links; categories, copyright and App Review notes beside them. |
| `test/store/store_screenshots_test.dart` | git | Renders the store pictures from the real screens. The pictures themselves are not kept in git. |
| `tooling/mobile/check-store-listing.mjs` | git | Every store text present, within the store's limit, links on www.munaxa.com, "Munaxa" in Latin letters in Arabic. |
| `.github/workflows/mobile-store-check.yml` | every PR that changes the app | Store text check, store pictures, and a Fastlane Android build signed by a throwaway key. No secret, uploads nothing. |
| `.github/workflows/mobile-store-release.yml` | by hand, from main | Builds, and when asked uploads, with the real keys. |

## The lanes

```bash
cd apps/mobile
bundle install
bundle exec fastlane screenshots       # 40 pictures + the Play feature graphic, about 40 seconds
bundle exec fastlane android build     # build/store/munaxa-work-1.0.<n>.aab, signed by the upload key
bundle exec fastlane android upload    # that .aab to a Play testing track, as a draft
bundle exec fastlane android listing   # Play text, icon, feature graphic, pictures
bundle exec fastlane ios build         # build/store/munaxa-work-1.0.<n>.ipa (macOS only)
bundle exec fastlane ios upload        # that .ipa to TestFlight
bundle exec fastlane ios listing       # App Store text and pictures; never submits for review
```

`STORE_BUILD_NUMBER` must be set for the build and upload lanes (the workflow uses 1000 + its run
number). `STORE_TARGET` is `testing` (default: work.test.munaxa.com) or `production`, which also
needs `MUNAXA_WORK_HOST` and `MUNAXA_IDENTITY_ISSUER`.

Safety built in:

- A Play upload is always a **draft**; the owner presses "Start rollout" in Play Console. The lane
  accepts only the `internal`, `alpha` (closed testing) and `beta` (open testing) tracks; production
  is released from Play Console.
- The Android build stops unless the bundle has exactly one signer and it is not the public Testing
  key. With the variable `MUNAXA_ANDROID_UPLOAD_SHA256` set, it must be that key.
- The iPhone build signs in a temporary keychain that disappears with the build machine.
- `ios listing` runs with `submit_for_review: false`.

## Pictures

| Store | Size (pixels) | Files |
| ----- | ------------- | ----- |
| Google Play, phone | 1080 x 1920 | `metadata/android/<lang>/images/phoneScreenshots/` |
| Google Play, feature graphic | 1024 x 500 | `metadata/android/<lang>/images/featureGraphic.png` |
| App Store, iPhone 6.9" | 1320 x 2868 | `screenshots/<lang>/` |
| App Store, iPhone 6.3" | 1206 x 2622 | `screenshots/<lang>/` |
| App Store, iPad 13" (the app runs on iPad) | 2064 x 2752 | `screenshots/<lang>/` |

Five screens in each: Home with the clock-in card, Leave, the New request chooser, a payslip, the
attendance week. English and Arabic. The data is the made-up company in `test/fake_backend.dart`,
so no real person appears. To change the screens, edit `screens` in the test.

## Secrets and variables

Add them in GitHub: **Settings > Environments > New environment "store-publishing"**, then
"Add environment secret" or "Add environment variable". Add yourself as a required reviewer of the
environment, and every store run waits for your Approve.

| Name | Kind | Store | What it is |
| ---- | ---- | ----- | ---------- |
| `MUNAXA_ANDROID_KEYSTORE_BASE64` | secret | Play | The upload key file (`.jks`), base64 |
| `MUNAXA_ANDROID_KEYSTORE_PASSWORD` | secret | Play | Its password |
| `MUNAXA_ANDROID_KEY_ALIAS` | secret | Play | The key's alias inside it |
| `MUNAXA_ANDROID_KEY_PASSWORD` | secret | Play | The key's password |
| `MUNAXA_ANDROID_UPLOAD_SHA256` | variable | Play | The upload key's SHA-256 (optional; checked when set) |
| `GOOGLE_PLAY_JSON_KEY` | secret | Play | The Google Cloud service account JSON that Play Console allowed to release |
| `APPLE_TEAM_ID` | variable | Apple | The 10-character Team ID (developer.apple.com > Membership) |
| `APP_STORE_CONNECT_KEY_ID` | secret | Apple | App Store Connect API key ID |
| `APP_STORE_CONNECT_ISSUER_ID` | secret | Apple | Its issuer ID |
| `APP_STORE_CONNECT_KEY_P8` | secret | Apple | The `.p8` key file's text |
| `IOS_DISTRIBUTION_P12_BASE64` | secret | Apple | The Apple Distribution certificate with its private key (`.p12`), base64 |
| `IOS_DISTRIBUTION_P12_PASSWORD` | secret | Apple | The `.p12` password |
| `APP_REVIEW_DEMO_USER`, `APP_REVIEW_DEMO_PASSWORD` | secret | Apple | The demo account App Review signs in with |
| `MUNAXA_WORK_PRODUCTION_HOST`, `MUNAXA_IDENTITY_PRODUCTION_ISSUER` | variable | both | Only for `target: production` |

## Running a release

**Actions > Mobile store release > Run workflow**, branch `main`:

| Store | Step | Result |
| ----- | ---- | ------ |
| google-play | build | A signed `.aab` attached to the run. Use this for the very first upload, which Play only accepts by hand in Play Console. |
| google-play | build-and-upload | The `.aab` on the chosen track as a draft. |
| google-play | listing | Fresh pictures, then the Play text and pictures. |
| app-store | build | A signed `.ipa` attached to the run. |
| app-store | build-and-upload | The build in TestFlight, usually ready to test 10 to 30 minutes later. |
| app-store | listing | Fresh pictures, then the App Store text and pictures. |

Release notes: edit `metadata/android/<lang>/changelogs/default.txt` and
`metadata/ios/<lang>/release_notes.txt` in the release's pull request.

## Later

- **Company sign-in (Microsoft or Google):** on Android, add the Play app signing key's SHA-256
  (Play Console > Test and release > App integrity) to `WORK_MOBILE_ANDROID_SHA256`. On iPhone the
  button is hidden until the Associated Domains entitlement and `apple-app-site-association` exist;
  then build with `--dart-define=MUNAXA_IOS_COMPANY_SIGN_IN=true`.
- **iPhone push:** add the Apple push key (APNs) to the Firebase project, then pass the iOS Firebase
  settings in `ios build`.
- **Android target API:** Google Play raises it each August; Flutter's default is API 36 today.
