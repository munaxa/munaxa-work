# ADR-0101 — Store publishing with Fastlane, store pictures from the real screens

**Status** Accepted by implementation
**Date** 2026-12-14
**Author** Munaxa Work engineering
**Approval** Owner asked for Fastlane and automatic store screenshots, then for a check against both
stores' rules (14 Dec 2026)

## Decision

Munaxa Work reaches Google Play and the App Store through Fastlane, kept in `apps/mobile/fastlane`
and pinned by `apps/mobile/Gemfile.lock`. Each lane does one step: `screenshots`, `android build`,
`android upload`, `android listing`, `ios build`, `ios upload`, `ios listing`. The manual workflow
`mobile-store-release.yml` runs them from main with keys from the `store-publishing` environment's
secrets; `mobile-store-check.yml` runs on every pull request that changes the app, with no secret.

The store pictures are rendered by `test/store/store_screenshots_test.dart` from the real screens,
fonts and the made-up company of `test/fake_backend.dart`, in English and Arabic, at the exact pixel
sizes of each store (Play phone 1080 x 1920 and feature graphic 1024 x 500; iPhone 6.9" 1320 x 2868,
iPhone 6.3" 1206 x 2622, iPad 13" 2064 x 2752). They are made for each release and not kept in git.

The store text (English and Arabic, both stores) is committed under `fastlane/metadata` and checked
by `tooling/mobile/check-store-listing.mjs`: every file present, within each store's length limits,
links on www.munaxa.com, "Munaxa" in Latin letters in Arabic.

## Reason

The owner will open a Google Play account and an Apple Developer account. Without automation each
release means building, signing and uploading by hand on two stores, and pictures that go out of date
the first time a screen changes. Fastlane is the common open-source tool for both stores and runs on
the macOS and Linux runners the repository already uses.

Pictures from widget tests need no emulator, take about 40 seconds for all 40, and cannot show a
real person's data. The App Store refuses pictures with an alpha channel, so they are written as RGB
PNGs by a small encoder in the test, without a new package.

## Consequences

- Nothing goes live from the repository. A Play upload is a `draft` on internal, closed (alpha) or
  open (beta) testing that the owner rolls out in Play Console; production is not a lane. The App
  Store build stops at TestFlight; `ios listing` never submits for review.
- The Android bundle must be signed by the owner's upload key and never by the public Testing key:
  the lane reads the bundle's signer with `keytool` and stops otherwise. Play App Signing then signs
  what users install with Google's key, whose SHA-256 must be added to `WORK_MOBILE_ANDROID_SHA256`
  (comma separated) for company sign-in return links.
- `scripts/check-standards.mjs` recognises the Fastlane files: `Gemfile`, `Gemfile.lock`, `Fastfile`,
  `Appfile` by their fixed names, and the stores' language codes (`en-US`, `ar`, `ar-SA`) as folder
  names. Everything else in it is snake_case.
- The app gains a "Privacy policy" link on Me (beside "How to delete my account"), opening
  `https://www.munaxa.com/privacy/work-app`, the address both store listings give (App Store
  guideline 5.1.1(i), Google Play User Data policy).
- The iPhone app hides "Sign in with Microsoft or Google" until the Associated Domains entitlement and
  `apple-app-site-association` exist (`MUNAXA_IOS_COMPANY_SIGN_IN=true` turns it back on): without a
  Universal Link the browser cannot hand the sign-in back, and a reviewer who taps it is left in
  Safari (guideline 2.1). Android is unchanged.
- `ios/Runner/PrivacyInfo.xcprivacy` is the app's privacy manifest: no tracking, UserDefaults read
  for the app's own settings (CA92.1), and the data the app sends, matching the App Store labels.
- Store builds are numbered `1.0.<1000 + run>`, above every Testing APK build number.
- iPhone push stays off in store builds until the Apple push key is added to Firebase (ADR-0099).

## Alternatives considered

- **Building and uploading by hand in Android Studio, Xcode and the store websites.** Needs a Mac for
  every iPhone release and repeats the same steps every time.
- **Pictures from an emulator (integration_test or Fastlane screengrab/snapshot).** Slower, needs an
  Android emulator and an iOS simulator in CI, and the pictures depend on the emulator's state.
- **fastlane match for iPhone signing.** Needs a private Git repository or bucket for the encrypted
  certificates; one distribution certificate in a GitHub secret is enough for one app.
