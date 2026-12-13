import 'dart:io' show Platform;

import 'package:shared_preferences/shared_preferences.dart';

import 'token_store.dart';

/// Whether this copy of the app has run before. Kept in the app's own preferences, which the phone
/// deletes with the app, unlike the iPhone Keychain, which keeps its entries after the app is
/// removed.
abstract class InstallMarker {
  Future<bool> present();
  Future<void> set();
}

class PreferencesInstallMarker implements InstallMarker {
  static const _key = 'munaxa.work.installed';

  @override
  Future<bool> present() async =>
      await SharedPreferencesAsync().getBool(_key) ?? false;

  @override
  Future<void> set() => SharedPreferencesAsync().setBool(_key, true);
}

/// Owner, 13 Dec 2026: the app asks for the password again only after Sign out or after it was
/// removed and installed again. Android deletes the app's keystore entries with the app; an iPhone
/// keeps them in the Keychain, so a fresh install there would open signed in as the last person.
/// On the first run of an install, everything an earlier install left in the keystore is forgotten.
///
/// Only on iPhone: an Android update must never sign anyone out, and Android needs no help.
Future<void> forgetEarlierInstall(
  TokenStore store, {
  InstallMarker? marker,
  bool? isIPhone,
}) async {
  if (!(isIPhone ?? Platform.isIOS)) return;
  final check = marker ?? PreferencesInstallMarker();
  try {
    if (await check.present()) return;
    await store.forgetEverything();
    await check.set();
  } on Object {
    // Preferences unreadable: keep the session rather than sign the person out by mistake.
  }
}
