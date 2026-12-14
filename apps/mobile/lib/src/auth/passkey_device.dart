import 'dart:io' show Platform;

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

/// What the phone answered: the signed JSON to send to Identity, or why there is none.
class PasskeyResult {
  const PasskeyResult.signed(String this.json) : error = null;
  const PasskeyResult.failed(String this.error) : json = null;

  final String? json;

  /// `cancelled` (the person closed the sheet), `none` (no Munaxa passkey on this phone),
  /// `unsupported`, or `failed`.
  final String? error;
}

/// The phone's passkeys (Identity ADR-0018).
///
/// On Android the app asks the system itself (Credential Manager, `PasskeyChannel` in MainActivity).
/// An iPhone app can only do that with Apple's Associated Domains, which needs an Apple developer
/// account Munaxa does not have yet, so on iPhone [inApp] is false and the app signs in through the
/// Munaxa sign-in page in the system browser, where Safari offers the passkey, and sends people to
/// the web page to add or remove one.
abstract class PasskeyDevice {
  const PasskeyDevice();

  bool get inApp;

  /// Signs a new passkey for the options Identity sent.
  Future<PasskeyResult> create(String optionsJson);

  /// Signs Identity's sign-in challenge with a passkey the person picks.
  Future<PasskeyResult> get(String optionsJson);
}

class SystemPasskeys extends PasskeyDevice {
  const SystemPasskeys();

  static const _channel = MethodChannel('munaxa/passkeys');

  @override
  bool get inApp {
    if (kIsWeb) return false;
    try {
      return Platform.isAndroid;
    } on Object {
      return false;
    }
  }

  @override
  Future<PasskeyResult> create(String optionsJson) => _call('create', optionsJson);

  @override
  Future<PasskeyResult> get(String optionsJson) => _call('get', optionsJson);

  Future<PasskeyResult> _call(String method, String optionsJson) async {
    if (!inApp) return const PasskeyResult.failed('unsupported');
    try {
      final json = await _channel.invokeMethod<String>(method, optionsJson);
      return json == null ? const PasskeyResult.failed('failed') : PasskeyResult.signed(json);
    } on PlatformException catch (error) {
      const known = {'cancelled', 'none', 'unsupported'};
      return PasskeyResult.failed(known.contains(error.code) ? error.code : 'failed');
    } on MissingPluginException {
      return const PasskeyResult.failed('unsupported');
    }
  }
}
