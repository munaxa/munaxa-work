# The Testing signing key (not a secret)

`android/testing-signing/munaxa-work-testing.jks` signs the APK that people install to try Munaxa Work against **Testing**
(`work.test.munaxa.com`). It is committed on purpose, password `munaxa-work-testing`, so every
build of the Testing APK carries the same signature and installs over the previous one.

What it is trusted for, and nothing else: Testing's `/.well-known/assetlinks.json` names its
SHA-256 fingerprint, so Android lets this app (`com.munaxa.work`) open Testing's sign-in return link
`https://work.test.munaxa.com/app/signed-in`. The return carries a one-minute, single-use code that
is useless without the PKCE verifier only the app that started the sign-in holds.

```
SHA-256  27:90:29:2D:90:58:BF:C0:02:43:AA:E5:D5:5E:D2:43:26:61:C2:7E:71:4A:1E:B7:6B:A8:55:F7:FC:B0:3D:7F
```

**Never** put this fingerprint in production's `assetlinks.json`, and never upload an app signed
with it to a store. Production and store builds are signed with the owner's upload key, which is
never in this repository (`../README.md`, "Signing").

Guards: Gradle refuses this key for any host but Testing, CI fails an APK signed with any other key
(`tooling/mobile/check-apk-signer.mjs`), and the Platform stack refuses this fingerprint outside
nonprod.

The key is public, so anyone could sign an app as `com.munaxa.work` with it and Android would
install it over the Testing app. Testers install Munaxa Work only from the GitHub pre-release
page, and Testing holds no real personal data.
