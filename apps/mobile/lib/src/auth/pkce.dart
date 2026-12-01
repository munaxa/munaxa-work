import 'dart:convert';
import 'dart:math';

import 'package:crypto/crypto.dart';

/// PKCE (RFC 7636) and the `state` value for one sign-in.
///
/// The verifier never leaves the app until the code exchange, and only the app that holds it can
/// turn the one-minute code Identity hands back into tokens. That is what binds a code to this
/// install, since a native app can keep no client secret (Identity runbook native-sign-in.md).
class PkcePair {
  PkcePair._(this.verifier, this.challenge, this.state);

  factory PkcePair.generate([Random? random]) {
    final source = random ?? Random.secure();
    final verifier = _randomUrlSafe(source, 32);
    return PkcePair._(verifier, challengeFor(verifier), _randomUrlSafe(source, 24));
  }

  /// 43 characters of base64url: 32 random bytes, no padding.
  final String verifier;

  /// The S256 challenge sent to `authorize`.
  final String challenge;

  /// Echoed back by Identity; a return whose `state` differs is refused.
  final String state;

  static String challengeFor(String verifier) =>
      _unpadded(base64Url.encode(sha256.convert(ascii.encode(verifier)).bytes));

  static String _randomUrlSafe(Random source, int bytes) =>
      _unpadded(base64Url.encode(List<int>.generate(bytes, (_) => source.nextInt(256))));

  static String _unpadded(String value) => value.replaceAll('=', '');
}
