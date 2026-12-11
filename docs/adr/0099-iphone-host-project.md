# ADR-0099 — The iPhone host project is committed and checked as Xcode

**Status** Accepted by implementation
**Date** 2026-12-11
**Author** Munaxa Work engineering
**Approval** Owner asked for the iPhone app "as the Android one" (11 Dec 2026)

## Decision

The generated iOS host project lives in the repository at `apps/mobile/ios`, made by Flutter 3.50.1
(`flutter create --platforms ios --org com.munaxa`), with the bundle identifier `com.munaxa.work`
(the Android `applicationId`). The standards gate checks its names against Xcode's conventions, as
ADR-0031 did for Android. `mobile-testing-iphone.yml` builds it on a macOS runner without signing
and, from main, publishes the unsigned `.ipa` as a pre-release `work-mobile-iphone-testing-1.0.<run>`.

## Reason

The owner wants to try the app on his own iPhone before he pays for an Apple Developer account.
Without that account there is no TestFlight and no signing identity in CI. An unsigned `.ipa` can be
signed on the tester's own computer with a free Apple ID (Sideloadly), which Apple allows for the
person's own devices for 7 days. The Dart code is already shared with Android; only the host was
missing.

Xcode chooses the host project's names (`Runner.xcodeproj`, `Assets.xcassets`, `Base.lproj`,
`AppDelegate.swift`, `Icon-App-20x20@2x.png`), as Gradle chooses Android's.

## Consequences

- `scripts/check-standards.mjs` recognises `apps/mobile/ios/` as its own ecosystem: folders are a
  `PascalCase` or lowercase word with an optional Xcode extension (`Runner.xcodeproj`, `en.lproj`),
  files are words joined by `.`, `-` or `@`; no spaces or underscores. Checked, not excluded.
- What the Android app does, the iPhone app does: same screens, sign-in (Identity native routes,
  client `work-mobile`), biometric lock (Face ID, `NSFaceIDUsageDescription`), location only while
  open (`NSLocationWhenInUseUsageDescription`, no background mode), camera and photos for documents,
  refresh token in the Keychain (`first_unlock_this_device`, not backed up to another phone), iOS 15.5 or later (the map needs it), English
  and Arabic permission texts, "Munaxa" in Latin letters in both, the brand icon.
- The pay screen's `munaxa/secure_screen` channel is answered on iPhone too: the app covers itself
  in the brand colour in the app switcher and while the screen is recorded or mirrored. iOS lets no
  app block a still screenshot, which Android's `FLAG_SECURE` does; that gap is recorded here.
- Push notifications are off in the iPhone build: no Firebase settings are passed, and there is no
  `aps-environment` entitlement. They need an Apple push key in Firebase, which needs the paid
  account, and a free Apple ID cannot sign that entitlement.
- "Sign in with Microsoft or Google" returns through an https link, which on iPhone needs the
  Associated Domains entitlement and an `apple-app-site-association` file naming the Apple Team ID.
  Both wait for the paid account; email and password sign-in, two-step, the forgotten password and
  employee number sign-in all work without them.
- Nothing changes on the server: Identity's native sign-in is a JSON API that does not ask which
  phone is calling, and `work-mobile` is already a listed client in Testing.

## Alternatives considered

- **Wait for the Apple Developer account and TestFlight.** Rejected for now: the owner asked to try
  the app first. TestFlight replaces the unsigned build later; this host project is the one it uses.
- **Generate the host project in CI on each run.** Rejected for ADR-0031's reason: the bundle ID,
  permission texts and icon are product decisions that must be reviewable in a diff.
- **Exclude `apps/mobile/ios` from the standards gate.** Rejected, as in ADR-0029 and ADR-0031.
