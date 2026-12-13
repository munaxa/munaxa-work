import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// What survives an app restart: the refresh token and the organisation it belongs to.
///
/// Kept in the platform keystore (Android Keystore-backed encrypted storage, iOS Keychain with
/// "after first unlock, this device only"), never in plain preferences, never in a backup and never
/// in a log. The access token is never stored: it lives in memory and dies with the process
/// (Identity runbook native-sign-in.md, "What the app must do").
abstract class TokenStore {
  Future<StoredSession?> read();
  Future<void> write(StoredSession session);
  Future<void> clear();

  /// Small, non-secret preferences that should outlive a sign-out (language, the app lock).
  Future<String?> preference(String key);
  Future<void> setPreference(String key, String? value);

  /// Everything this app keeps in the keystore: the session and the preferences.
  Future<void> forgetEverything();
}

class StoredSession {
  const StoredSession({required this.refreshToken, required this.organization});

  final String refreshToken;
  final String organization;
}

class SecureTokenStore implements TokenStore {
  SecureTokenStore([FlutterSecureStorage? storage])
    : _storage =
          storage ??
          const FlutterSecureStorage(
            aOptions: AndroidOptions(resetOnError: true),
            iOptions: IOSOptions(accessibility: KeychainAccessibility.first_unlock_this_device),
          );

  final FlutterSecureStorage _storage;

  static const _refreshKey = 'munaxa.work.refresh';
  static const _organizationKey = 'munaxa.work.organization';
  static const _preferencePrefix = 'munaxa.work.pref.';

  @override
  Future<StoredSession?> read() async {
    try {
      final refresh = await _storage.read(key: _refreshKey);
      final organization = await _storage.read(key: _organizationKey);
      if (refresh == null || refresh.isEmpty || organization == null) return null;
      return StoredSession(refreshToken: refresh, organization: organization);
    } on Object {
      // An unreadable keystore (a restored device, a changed lock screen) is a signed-out app,
      // never a crash.
      return null;
    }
  }

  @override
  Future<void> write(StoredSession session) async {
    await _storage.write(key: _refreshKey, value: session.refreshToken);
    await _storage.write(key: _organizationKey, value: session.organization);
  }

  @override
  Future<void> clear() async {
    await _storage.delete(key: _refreshKey);
    await _storage.delete(key: _organizationKey);
  }

  @override
  Future<void> forgetEverything() async {
    try {
      await _storage.deleteAll();
    } on Object {
      // Nothing readable is left to forget.
    }
  }

  @override
  Future<String?> preference(String key) async {
    try {
      return await _storage.read(key: '$_preferencePrefix$key');
    } on Object {
      return null;
    }
  }

  @override
  Future<void> setPreference(String key, String? value) async {
    if (value == null) {
      await _storage.delete(key: '$_preferencePrefix$key');
    } else {
      await _storage.write(key: '$_preferencePrefix$key', value: value);
    }
  }
}

/// For tests: the same contract, in memory.
class MemoryTokenStore implements TokenStore {
  StoredSession? session;
  final Map<String, String> preferences = {};

  @override
  Future<StoredSession?> read() async => session;

  @override
  Future<void> write(StoredSession value) async => session = value;

  @override
  Future<void> clear() async => session = null;

  @override
  Future<void> forgetEverything() async {
    session = null;
    preferences.clear();
  }

  @override
  Future<String?> preference(String key) async => preferences[key];

  @override
  Future<void> setPreference(String key, String? value) async {
    if (value == null) {
      preferences.remove(key);
    } else {
      preferences[key] = value;
    }
  }
}
