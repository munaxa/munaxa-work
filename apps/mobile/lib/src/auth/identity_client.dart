import 'dart:async';
import 'dart:convert';
import 'dart:io' show Platform;

import 'package:http/http.dart' as http;

import '../config.dart';
import 'pkce.dart';

/// Munaxa Identity's native sign-in, as a client (Identity runbook native-sign-in.md).
///
/// The app's own sign-in form (Identity ADR-0012): `password`, then `two-step` or `organization`
/// when Identity asks for them. Only Microsoft or Google sign-in opens the system browser, at the
/// company's own page with the address typed in the app (Identity ADR-0014): `authorize` happens
/// there, `token` exchanges or refreshes, and `revoke` signs this device out. Two-step settings and
/// the forgotten password are the app's own screens too (`account/*`, `password-reset/*`). No cookie
/// and no client secret ever travel with any of them.
///
/// The password is sent once, to Identity over TLS, and never kept, logged or stored.
class IdentityClient {
  IdentityClient(this.config, {http.Client? httpClient}) : _http = httpClient ?? http.Client();

  final AppConfig config;
  final http.Client _http;

  static const Duration _timeout = Duration(seconds: 20);

  /// The same on every call: Identity ties a two-step challenge to the device that asked for it, and
  /// lists the session under this name.
  static final Map<String, String> _headers = {
    'content-type': 'application/json',
    'accept': 'application/json',
    'user-agent': 'MunaxaWork/1 (${_platform()})',
  };

  static String _platform() {
    try {
      return Platform.isIOS ? 'iPhone' : 'Android';
    } on Object {
      return 'mobile';
    }
  }

  /// The address and password typed on the sign-in screen.
  Future<FormAnswer> signInWithPassword(String identifier, String password, {String? organization}) =>
      _form(config.passwordUri, {
        'client_id': config.clientId,
        'identifier': identifier.trim(),
        'password': password,
        'organization': ?organization,
      });

  /// The organisation the person picked from their own list.
  Future<FormAnswer> chooseOrganization(String choice, String organization) =>
      _form(config.organizationUri, {'client_id': config.clientId, 'choice': choice, 'organization': organization});

  /// The six-digit code, or a recovery code.
  Future<FormAnswer> twoStep(String challenge, {String? code, String? recoveryCode}) => _form(config.twoStepUri, {
    'client_id': config.clientId,
    'challenge': challenge,
    'code': ?code,
    'recovery_code': ?recoveryCode,
  });

  /// A passkey challenge for the sign-in screen (Identity ADR-0018): `handle`, and the `options`
  /// to hand to the phone. No account is named: the phone offers the passkeys it holds for Munaxa.
  Future<AccountAnswer> passkeySignInOptions() => _account('passkey/options', null, body: {});

  /// The phone's signed answer to [passkeySignInOptions]. What follows is what follows a password:
  /// tokens, or the organisations to pick from; never a two-step code, because a passkey is two
  /// steps on its own.
  Future<FormAnswer> signInWithPasskey(String handle, Map<String, Object?> credential) =>
      _form(config.nativeUri('passkey'), {'client_id': config.clientId, 'handle': handle, 'credential': credential});

  Future<FormAnswer> _form(Uri uri, Map<String, Object?> body) async {
    final http.Response response;
    try {
      response = await _http.post(uri, headers: _headers, body: jsonEncode(body)).timeout(_timeout);
    } on Object {
      return const FormAnswer.unreachable();
    }
    final json = _json(response.body);
    if (response.statusCode == 200) {
      final tokens = _tokensOf(json);
      if (tokens != null) return FormAnswer.granted(tokens);
      final next = json['next'];
      final challenge = json['challenge'];
      if (next == 'two_step' && challenge is String) return FormAnswer.twoStep(challenge);
      final choice = json['choice'];
      final list = json['organizations'];
      if (next == 'choose_organization' && choice is String && list is List) {
        final organizations = [
          for (final item in list.whereType<Map<String, Object?>>())
            if (item['key'] is String)
              OrganizationOption(
                key: item['key'] as String,
                name: item['name'] is String ? item['name'] as String : item['key'] as String,
              ),
        ];
        if (organizations.isNotEmpty) return FormAnswer.chooseOrganization(choice, organizations);
      }
      return const FormAnswer.refused('failed');
    }
    if (response.statusCode >= 500) return const FormAnswer.unreachable();
    final error = json['error'];
    final retryAfter = int.tryParse(response.headers['retry-after'] ?? '');
    // Identity's own limits answer `slow_down`; the edge limit in front of it answers 429 with a
    // `code` instead. Both mean the same to the person: wait, then try again.
    final code = error is String ? error : (response.statusCode == 429 ? 'slow_down' : 'failed');
    return FormAnswer.refused(code, retryAfterSeconds: retryAfter);
  }

  /// The page the system browser opens. With [loginHint] (the address typed in the app) Identity
  /// sends the browser straight to that company's Microsoft or Google page, so only the password is
  /// typed there.
  Uri authorizeUrl(PkcePair pkce, {String? organization, String? loginHint, String? language}) =>
      config.authorizeUri.replace(
        queryParameters: {
          'response_type': 'code',
          'client_id': config.clientId,
          'redirect_uri': config.redirectUri.toString(),
          'state': pkce.state,
          'code_challenge': pkce.challenge,
          'code_challenge_method': 'S256',
          'organization': ?organization,
          if (loginHint != null) ...{'login_hint': loginHint.trim(), 'sign_in': 'company'},
          'lang': ?language,
        },
      );

  // ---------------------------------------------------------------------------------------------
  // Two-step settings (Identity ADR-0014): this device's own session, by its access token.

  /// Whether two-step is on, required, and how many recovery codes are left.
  Future<AccountAnswer> twoStepStatus(String accessToken) =>
      _account('account/two-step', accessToken, query: {'client_id': config.clientId});

  /// "Confirm it's you": the password, plus a code when two-step is on. Opens a short window in
  /// which the two-step settings can be changed.
  Future<AccountAnswer> confirmAccount(
    String accessToken, {
    required String password,
    String? code,
    String? recoveryCode,
  }) => _account(
    'account/confirm',
    accessToken,
    body: {'password': password, 'code': ?code, 'recovery_code': ?recoveryCode},
  );

  /// A new secret for the authenticator app.
  Future<AccountAnswer> startTwoStep(String accessToken) => _account('account/two-step/setup', accessToken, body: {});

  /// The first code from the authenticator app: two-step is on, and the recovery codes come back once.
  Future<AccountAnswer> confirmTwoStep(String accessToken, String code) =>
      _account('account/two-step/confirm', accessToken, body: {'code': code});

  Future<AccountAnswer> turnOffTwoStep(String accessToken) => _account('account/two-step/off', accessToken, body: {});

  Future<AccountAnswer> newRecoveryCodes(String accessToken) =>
      _account('account/two-step/recovery-codes', accessToken, body: {});

  // ---------------------------------------------------------------------------------------------
  // My passkeys (Identity ADR-0018): this device's session. Adding or removing needs a sign-in in
  // the last few minutes or [confirmAccount], or Identity answers `confirm_required`.

  /// The passkeys on this account, whether a change needs "Confirm it's you" first (`confirmed`),
  /// and whether the company has switched the password off for this person (`password_off`).
  Future<AccountAnswer> passkeys(String accessToken) =>
      _account('account/passkeys', accessToken, query: {'client_id': config.clientId});

  /// The options for a new passkey, to hand to the phone, and the `handle` to finish with.
  Future<AccountAnswer> newPasskeyOptions(String accessToken) =>
      _account('account/passkeys/options', accessToken, body: {});

  /// The phone's signed new passkey. Identity names it after the phone unless [name] is given.
  Future<AccountAnswer> addPasskey(
    String accessToken, {
    required String handle,
    required Map<String, Object?> credential,
    String? name,
  }) => _account('account/passkeys', accessToken, body: {'handle': handle, 'credential': credential, 'name': ?name});

  /// Removes one passkey. Refused (`last_passkey_required`) when the company signs this person in
  /// with a passkey only and it is their last one.
  Future<AccountAnswer> removePasskey(String accessToken, String id) =>
      _account('account/passkeys/remove', accessToken, body: {'id': id});

  // ---------------------------------------------------------------------------------------------
  // My devices and my password (Identity, the app's own screens): this device's session.

  /// Where this account is signed in: this phone first, then the others by last use. A coarse
  /// device name only ("Android", "Chrome on Windows"), never an address.
  Future<AccountAnswer> devices(String accessToken) =>
      _account('account/sessions', accessToken, query: {'client_id': config.clientId});

  /// Signs out every other device; this phone stays signed in.
  Future<AccountAnswer> signOutOtherDevices(String accessToken) =>
      _account('account/sessions/sign-out-others', accessToken, body: {});

  /// The current password, then the new one. When two-step is on Identity first answers
  /// `confirm_required`: [confirmAccount] with a code, then this again. Every session of the
  /// account ends on success, this phone's included.
  Future<AccountAnswer> changePassword(
    String accessToken, {
    required String currentPassword,
    required String newPassword,
  }) => _account(
    'account/password',
    accessToken,
    body: {'current_password': currentPassword, 'new_password': newPassword},
  );

  // ---------------------------------------------------------------------------------------------
  // Forgotten password, by an emailed code (Identity ADR-0014). No session.

  /// Emails a code to [identifier]. Identity answers the same whether or not the address has an
  /// account.
  Future<AccountAnswer> requestPasswordReset(String identifier, {String? language}) =>
      _account('password-reset', null, body: {'identifier': identifier.trim(), 'lang': ?language});

  /// The emailed code, exchanged for a one-time reset token.
  Future<AccountAnswer> redeemResetCode(String identifier, String code) => _account(
    'password-reset/code',
    null,
    body: {'identifier': identifier.trim(), 'code': code.replaceAll(RegExp(r'\s'), '')},
  );

  /// A one-time setup code the person's administrator gave them in Munaxa Work, for a login with no
  /// email address (Identity ADR-0015), exchanged for a one-time reset token like an emailed code.
  Future<AccountAnswer> redeemSetupCode({
    required String organization,
    required String employeeNumber,
    required String code,
  }) => _account(
    'setup-code',
    null,
    body: {
      'organization': organization.trim(),
      'employee_number': employeeNumber.trim(),
      'code': code.replaceAll(RegExp(r'\s'), ''),
    },
  );

  /// The new password. Every session of the account ends, this phone's included.
  Future<AccountAnswer> setNewPassword({
    required String organization,
    required String resetToken,
    required String password,
  }) => _account(
    'password-reset/new-password',
    null,
    body: {'organization': organization, 'reset_token': resetToken, 'password': password},
  );

  Future<AccountAnswer> _account(
    String route,
    String? accessToken, {
    Map<String, Object?>? body,
    Map<String, String>? query,
  }) async {
    final uri = config.nativeUri(route).replace(queryParameters: query);
    final headers = {..._headers, 'authorization': ?(accessToken == null ? null : 'Bearer $accessToken')};
    final http.Response response;
    try {
      response =
          await (body == null
                  ? _http.get(uri, headers: headers)
                  : _http.post(uri, headers: headers, body: jsonEncode({'client_id': config.clientId, ...body})))
              .timeout(_timeout);
    } on Object {
      return const AccountAnswer.unreachable();
    }
    final json = _json(response.body);
    if (response.statusCode == 200) return AccountAnswer(200, json);
    if (response.statusCode >= 500) return const AccountAnswer.unreachable();
    final error = json['error'];
    return AccountAnswer(
      response.statusCode,
      json,
      error: error is String ? error : (response.statusCode == 429 ? 'slow_down' : 'failed'),
      retryAfterSeconds: int.tryParse(response.headers['retry-after'] ?? ''),
    );
  }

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
    if (uri.scheme != expected.scheme || uri.host != expected.host || uri.path != expected.path) {
      return const SignInReturn.failed('failed');
    }
    final query = uri.queryParameters;
    if (query['state'] != pkce.state) return const SignInReturn.failed('failed');
    if (query['iss'] != config.identityIssuer) return const SignInReturn.failed('failed');
    final error = query['error'];
    if (error != null) {
      // Company sign-in names why it stopped, so the app can say it in the person's words.
      final description = query['error_description'];
      if (error == 'access_denied' && _companyOutcomes.contains(description)) {
        return SignInReturn.failed(description!);
      }
      return SignInReturn.failed(error);
    }
    final code = query['code'];
    if (code == null || code.isEmpty) return const SignInReturn.failed('failed');
    return SignInReturn.code(code);
  }

  static const _companyOutcomes = {'company_sign_in_not_offered', 'company_sign_in_failed'};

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
  /// Signs this device out at Identity. With no access token (the app was restarted), the refresh
  /// token and its [organization] are enough. `false`: Identity could not be reached, so the caller
  /// keeps the refresh token to try again ([SessionController.retryPendingSignOut]).
  Future<bool> revoke({String? accessToken, String? refreshToken, String? organization}) async {
    try {
      final response = await _http
          .post(
            config.revokeUri,
            headers: _headers,
            body: jsonEncode({
              'access_token': ?accessToken,
              'refresh_token': ?refreshToken,
              'organization': ?organization,
            }),
          )
          .timeout(_timeout);
      // Identity answers 200 whether or not it knew the token (RFC 7009); anything else is not an
      // answer about the token, so the sign-out is tried again later.
      return response.statusCode == 200;
    } on Object {
      return false;
    }
  }

  Future<TokenAnswer> _token(Map<String, String> form) async {
    final http.Response response;
    try {
      response = await _http.post(config.tokenUri, headers: _headers, body: jsonEncode(form)).timeout(_timeout);
    } on Object {
      return const TokenAnswer.unreachable();
    }
    if (response.statusCode == 200) {
      final tokens = _tokensOf(_json(response.body));
      return tokens == null ? const TokenAnswer.refused() : TokenAnswer.granted(tokens);
    }
    // 400 invalid_grant and 401 invalid_client mean "sign in again"; anything else is temporary.
    if (response.statusCode == 400 || response.statusCode == 401) {
      return const TokenAnswer.refused();
    }
    return const TokenAnswer.unreachable();
  }

  static Tokens? _tokensOf(Map<String, Object?> body) {
    final access = body['access_token'];
    final refresh = body['refresh_token'];
    final organization = body['organization'];
    final expiresIn = body['expires_in'];
    if (access is! String || refresh is! String || organization is! String) return null;
    return Tokens(
      accessToken: access,
      refreshToken: refresh,
      organization: organization,
      expiresAt: DateTime.now().add(Duration(seconds: expiresIn is num ? expiresIn.toInt() : 300)),
    );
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

/// What a two-step settings or password reset route answered.
class AccountAnswer {
  const AccountAnswer(this.status, this.body, {this.error, this.retryAfterSeconds});
  const AccountAnswer.unreachable() : status = 0, body = const {}, error = 'offline', retryAfterSeconds = null;

  /// The HTTP status; 0 when Identity could not be reached (or answered 5xx).
  final int status;
  final Map<String, Object?> body;

  /// Identity's error code (`invalid_credentials`, `confirm_required`, `invalid_code`, ...), or
  /// `offline`.
  final String? error;
  final int? retryAfterSeconds;

  bool get ok => status == 200;

  String? text(String key) => body[key] is String ? body[key] as String : null;
  bool flag(String key) => body[key] == true;
  int? number(String key) => body[key] is num ? (body[key] as num).toInt() : null;
  List<String> texts(String key) => body[key] is List
      ? [
          for (final item in body[key] as List)
            if (item is String) item,
        ]
      : const [];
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
  const TokenAnswer.refused() : tokens = null, refusedOutright = true;
  const TokenAnswer.unreachable() : tokens = null, refusedOutright = false;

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

/// One organisation the person may sign in to, by its name.
class OrganizationOption {
  const OrganizationOption({required this.key, required this.name});

  final String key;
  final String name;
}

/// What the sign-in form's step answered.
class FormAnswer {
  const FormAnswer.granted(Tokens this.tokens)
    : challenge = null,
      choice = null,
      organizations = const [],
      error = null,
      retryAfterSeconds = null;
  const FormAnswer.twoStep(String this.challenge)
    : tokens = null,
      choice = null,
      organizations = const [],
      error = null,
      retryAfterSeconds = null;
  const FormAnswer.chooseOrganization(String this.choice, this.organizations)
    : tokens = null,
      challenge = null,
      error = null,
      retryAfterSeconds = null;
  const FormAnswer.refused(String this.error, {this.retryAfterSeconds})
    : tokens = null,
      challenge = null,
      choice = null,
      organizations = const [];
  const FormAnswer.unreachable()
    : tokens = null,
      challenge = null,
      choice = null,
      organizations = const [],
      error = 'offline',
      retryAfterSeconds = null;

  final Tokens? tokens;
  final String? challenge;
  final String? choice;
  final List<OrganizationOption> organizations;

  /// Identity's error code (`invalid_credentials`, `invalid_code`, `slow_down`, ...) or `offline`.
  final String? error;
  final int? retryAfterSeconds;
}
