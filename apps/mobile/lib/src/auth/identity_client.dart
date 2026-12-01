import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import '../config.dart';
import 'pkce.dart';

/// Munaxa Identity's native sign-in, as a client (Identity runbook native-sign-in.md).
///
/// Three calls: `authorize` happens in the system browser, `token` exchanges or refreshes, and
/// `revoke` signs this device out. No cookie and no client secret ever travel with them.
class IdentityClient {
  IdentityClient(this.config, {http.Client? httpClient})
      : _http = httpClient ?? http.Client();

  final AppConfig config;
  final http.Client _http;

  static const Duration _timeout = Duration(seconds: 20);

  /// The page the system browser opens.
  Uri authorizeUrl(PkcePair pkce, {String? organization}) =>
      config.authorizeUri.replace(queryParameters: {
        'response_type': 'code',
        'client_id': config.clientId,
        'redirect_uri': config.redirectUri.toString(),
        'state': pkce.state,
        'code_challenge': pkce.challenge,
        'code_challenge_method': 'S256',
        'organization': ?organization,
      });

  /// Reads what came back to the return link: a code to exchange, or why the sign-in stopped.
  ///
  /// Refused unless it is exactly our return link, carries our `state`, and names Identity as its
  /// issuer (RFC 9207), so a link another page crafted cannot inject a code.
  SignInReturn readReturn(String address, PkcePair pkce) {
    final Uri uri;
    try {
      uri = Uri.parse(address);
    } on FormatException {
      return const SignInReturn.failed('failed');
    }
    final expected = config.redirectUri;
    if (uri.scheme != expected.scheme ||
        uri.host != expected.host ||
        uri.path != expected.path) {
      return const SignInReturn.failed('failed');
    }
    final query = uri.queryParameters;
    if (query['state'] != pkce.state) return const SignInReturn.failed('failed');
    if (query['iss'] != config.identityIssuer) return const SignInReturn.failed('failed');
    final error = query['error'];
    if (error != null) return SignInReturn.failed(error);
    final code = query['code'];
    if (code == null || code.isEmpty) return const SignInReturn.failed('failed');
    return SignInReturn.code(code);
  }

  Future<TokenAnswer> exchange(String code, PkcePair pkce) => _token({
        'grant_type': 'authorization_code',
        'client_id': config.clientId,
        'code': code,
        'redirect_uri': config.redirectUri.toString(),
        'code_verifier': pkce.verifier,
      });

  Future<TokenAnswer> refresh(String refreshToken, String organization) => _token({
        'grant_type': 'refresh_token',
        'client_id': config.clientId,
        'refresh_token': refreshToken,
        'organization': organization,
      });

  /// Ends this device's session at Identity. Best effort: the app forgets its tokens either way.
  Future<void> revoke({String? accessToken, String? refreshToken}) async {
    try {
      await _http
          .post(
            config.revokeUri,
            headers: const {'content-type': 'application/json', 'accept': 'application/json'},
            body: jsonEncode({
              'access_token': ?accessToken,
              'refresh_token': ?refreshToken,
            }),
          )
          .timeout(_timeout);
    } on Object {
      // Offline or refused: the tokens are deleted on the phone regardless, and the session ends
      // at Identity when its refresh token expires.
    }
  }

  Future<TokenAnswer> _token(Map<String, String> form) async {
    final http.Response response;
    try {
      response = await _http
          .post(
            config.tokenUri,
            headers: const {'content-type': 'application/json', 'accept': 'application/json'},
            body: jsonEncode(form),
          )
          .timeout(_timeout);
    } on Object {
      return const TokenAnswer.unreachable();
    }
    if (response.statusCode == 200) {
      final body = _json(response.body);
      final access = body['access_token'];
      final refresh = body['refresh_token'];
      final organization = body['organization'];
      final expiresIn = body['expires_in'];
      if (access is String && refresh is String && organization is String) {
        return TokenAnswer.granted(
          Tokens(
            accessToken: access,
            refreshToken: refresh,
            organization: organization,
            expiresAt: DateTime.now().add(
              Duration(seconds: expiresIn is num ? expiresIn.toInt() : 300),
            ),
          ),
        );
      }
      return const TokenAnswer.refused();
    }
    // 400 invalid_grant and 401 invalid_client mean "sign in again"; anything else is temporary.
    if (response.statusCode == 400 || response.statusCode == 401) {
      return const TokenAnswer.refused();
    }
    return const TokenAnswer.unreachable();
  }

  static Map<String, Object?> _json(String text) {
    try {
      final value = jsonDecode(text);
      return value is Map<String, Object?> ? value : const {};
    } on FormatException {
      return const {};
    }
  }
}

class Tokens {
  const Tokens({
    required this.accessToken,
    required this.refreshToken,
    required this.organization,
    required this.expiresAt,
  });

  final String accessToken;
  final String refreshToken;
  final String organization;
  final DateTime expiresAt;
}

/// The token endpoint's answer: tokens, a refusal (sign in again), or no answer (try later).
class TokenAnswer {
  const TokenAnswer.granted(Tokens this.tokens) : refusedOutright = false;
  const TokenAnswer.refused()
      : tokens = null,
        refusedOutright = true;
  const TokenAnswer.unreachable()
      : tokens = null,
        refusedOutright = false;

  final Tokens? tokens;
  final bool refusedOutright;
}

/// What the browser sent back to the return link.
class SignInReturn {
  const SignInReturn.code(String this.code) : error = null;
  const SignInReturn.failed(String this.error) : code = null;

  final String? code;
  final String? error;
}
