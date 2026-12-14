import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter_web_auth_2/flutter_web_auth_2.dart';

import '../config.dart';
import 'identity_client.dart';
import 'passkey_device.dart';
import 'pkce.dart';
import 'token_store.dart';

enum SessionPhase { starting, signedOut, signingIn, signedIn }

/// A sign-in that is half way: Identity asked for the two-step code, or which organisation.
class SignInStep {
  const SignInStep.twoStep(String this.challenge) : choice = null, organizations = const [];
  const SignInStep.chooseOrganization(String this.choice, this.organizations) : challenge = null;

  final String? challenge;
  final String? choice;
  final List<OrganizationOption> organizations;

  bool get isTwoStep => challenge != null;
}

/// Opens the system browser at [url] and returns the address it came back to.
typedef BrowserSignIn = Future<String> Function(Uri url, AppConfig config);

Future<String> systemBrowserSignIn(Uri url, AppConfig config) => FlutterWebAuth2.authenticate(
  url: url.toString(),
  callbackUrlScheme: config.redirectUri.scheme,
  options: FlutterWebAuth2Options(
    httpsHost: config.redirectUri.host,
    httpsPath: config.redirectUri.path,
    // Five minutes: long enough to type a password and a two-step code.
    timeout: 300,
  ),
);

/// The one Munaxa session on this phone.
///
/// The access token lives only here, in memory. The refresh token is in the keystore and rotates
/// on every use: Identity ends the whole session if an old one is ever presented again, so refreshes
/// are single-flight and the newest token is always written before it is used.
class SessionController extends ChangeNotifier {
  SessionController({
    required this.config,
    required this.store,
    IdentityClient? identity,
    BrowserSignIn? browser,
    PasskeyDevice? passkeys,
  }) : identity = identity ?? IdentityClient(config),
       passkeys = passkeys ?? const SystemPasskeys(),
       _browser = browser ?? systemBrowserSignIn;

  final AppConfig config;
  final TokenStore store;
  final IdentityClient identity;
  final BrowserSignIn _browser;

  /// The phone's passkeys (Android in the app; iPhone through the browser, see [PasskeyDevice]).
  final PasskeyDevice passkeys;

  /// True from a sign-in with the password on this phone until the passkey offer has been shown
  /// (owner rule 4, 14 Dec 2026). Never true after a passkey, company or browser sign-in.
  bool offerPasskey = false;

  SessionPhase phase = SessionPhase.starting;

  /// Why the last sign-in did not finish: an Identity outcome or `failed`, `cancelled`, `offline`.
  String? lastError;

  /// With `slow_down`: how long Identity asked the person to wait.
  int? retryAfterSeconds;

  /// The step the sign-in form is on, between the password and the session.
  SignInStep? step;

  /// True while a form step is with Identity (the screen shows the button as busy).
  bool working = false;

  String? _accessToken;
  DateTime? _expiresAt;
  String? _organization;
  Future<bool>? _refreshing;

  /// Moves on at every sign-out, so a refresh that was already in flight cannot store its answer.
  int _generation = 0;

  String? get organization => _organization;

  /// On launch: a stored session opens the app straight away and is refreshed in the background.
  /// Identity refusing it signs the phone out; no connection leaves it to the next try, so a phone
  /// that wakes up offline is not sent back to the sign-in screen.
  Future<void> restore() async {
    unawaited(retryPendingSignOut());
    final stored = await store.read();
    if (stored == null) {
      _set(SessionPhase.signedOut);
      return;
    }
    _organization = stored.organization;
    _set(SessionPhase.signedIn);
    unawaited(_refresh());
  }

  /// The sign-in screen's address and password. The password is passed straight to Identity and
  /// is not kept anywhere in the app.
  /// With [organization], [identifier] may be the person's employee number there (Identity ADR-0015).
  Future<void> signInWithPassword(String identifier, String password, {String? organization}) async {
    await _formStep(() => identity.signInWithPassword(identifier, password, organization: organization));
    // Also when two-step or the organisation comes next: the password was right.
    if (lastError == null) offerPasskey = true;
  }

  /// Sign in with a passkey on this phone (Android). Identity's challenge goes to the phone, the
  /// person picks their Munaxa passkey and unlocks it, and the signed answer goes back to Identity.
  /// A closed sheet is no error on the screen.
  Future<void> signInWithPasskey() async {
    offerPasskey = false;
    await _formStep(() async {
      final started = await identity.passkeySignInOptions();
      final handle = started.text('handle');
      final options = started.body['options'];
      if (started.status == 404) return const FormAnswer.refused('passkey_off');
      if (!started.ok || handle == null || options is! Map) {
        return started.status == 0 ? const FormAnswer.unreachable() : FormAnswer.refused(started.error ?? 'failed');
      }
      final signed = await passkeys.get(jsonEncode(options));
      final json = signed.json;
      if (json == null) return FormAnswer.refused('passkey_${signed.error ?? 'failed'}');
      final Object? credential;
      try {
        credential = jsonDecode(json);
      } on FormatException {
        return const FormAnswer.refused('passkey_failed');
      }
      if (credential is! Map<String, Object?>) return const FormAnswer.refused('passkey_failed');
      return identity.signInWithPasskey(handle, credential);
    });
    if (lastError == 'passkey_cancelled') {
      lastError = null;
      notifyListeners();
    }
  }

  /// The six-digit code from the authenticator app, or a recovery code.
  Future<void> submitTwoStep({String? code, String? recoveryCode}) async {
    final challenge = step?.challenge;
    if (challenge == null) return;
    await _formStep(() => identity.twoStep(challenge, code: code, recoveryCode: recoveryCode));
  }

  /// The organisation picked from the person's own list.
  Future<void> pickOrganization(String organization) async {
    final choice = step?.choice;
    if (choice == null) return;
    await _formStep(() => identity.chooseOrganization(choice, organization));
  }

  /// Back to the address and password.
  void cancelStep() {
    step = null;
    lastError = null;
    notifyListeners();
  }

  Future<void> _formStep(Future<FormAnswer> Function() call) async {
    if (working || phase == SessionPhase.signingIn) return;
    final generation = _generation;
    working = true;
    lastError = null;
    retryAfterSeconds = null;
    notifyListeners();
    final FormAnswer answer;
    try {
      answer = await call();
    } finally {
      working = false;
    }
    if (generation != _generation) return;
    final tokens = answer.tokens;
    if (tokens != null) {
      step = null;
      await _accept(tokens);
      _set(SessionPhase.signedIn);
      return;
    }
    if (answer.challenge != null) {
      step = SignInStep.twoStep(answer.challenge!);
    } else if (answer.choice != null) {
      step = SignInStep.chooseOrganization(answer.choice!, answer.organizations);
    } else {
      lastError = answer.error ?? 'failed';
      retryAfterSeconds = answer.retryAfterSeconds;
      // A spent or expired step starts again from the password.
      if (lastError == 'expired' || lastError == 'locked') step = null;
    }
    notifyListeners();
  }

  /// Sign in in the browser. With [email] (typed in the app) it is Microsoft or Google sign-in:
  /// the browser opens straight at that company's page, for the password only. Without it, the
  /// browser shows Identity's own page (a step the app cannot do, such as a required password change).
  Future<void> signIn({String? organization, String? email, String? language}) async {
    if (phase == SessionPhase.signingIn) return;
    lastError = null;
    step = null;
    offerPasskey = false;
    _set(SessionPhase.signingIn);
    final pkce = PkcePair.generate();
    final String address;
    try {
      address = await _browser(
        identity.authorizeUrl(pkce, organization: organization, loginHint: email, language: language),
        config,
      );
    } on Object catch (error) {
      lastError = '$error'.contains('CANCELED') ? 'cancelled' : 'failed';
      _set(SessionPhase.signedOut);
      return;
    }
    final answer = identity.readReturn(address, pkce);
    if (answer.code == null) {
      lastError = answer.error ?? 'failed';
      _set(SessionPhase.signedOut);
      return;
    }
    final tokens = await identity.exchange(answer.code!, pkce);
    if (tokens.tokens == null) {
      lastError = tokens.refusedOutright ? 'failed' : 'offline';
      _set(SessionPhase.signedOut);
      return;
    }
    await _accept(tokens.tokens!);
    _set(SessionPhase.signedIn);
  }

  /// A live access token, refreshed first when it is about to expire. `null`: sign in again.
  Future<String?> accessToken({bool forceRefresh = false}) async {
    final expiresAt = _expiresAt;
    final fresh =
        _accessToken != null &&
        expiresAt != null &&
        DateTime.now().isBefore(expiresAt.subtract(const Duration(seconds: 30)));
    if (fresh && !forceRefresh) return _accessToken;
    final ok = await _refresh();
    return ok ? _accessToken : null;
  }

  /// A two-step settings call with this device's access token. A refused token is refreshed and the
  /// call tried once more; no token at all answers `invalid_token` (sign in again).
  Future<AccountAnswer> withAccessToken(Future<AccountAnswer> Function(String accessToken) call) async {
    final token = await accessToken();
    if (token == null) return const AccountAnswer(401, {}, error: 'invalid_token');
    final answer = await call(token);
    if (answer.status != 401) return answer;
    final fresh = await recoverFromUnauthorized();
    if (fresh == null) return answer;
    return call(fresh);
  }

  /// Called when the API says the token is no longer good (401 that is not "no company").
  Future<String?> recoverFromUnauthorized() => accessToken(forceRefresh: true);

  Future<void> signOut() async {
    _generation++;
    step = null;
    final stored = await store.read();
    final access = _accessToken;
    _forget();
    await store.clear();
    _set(SessionPhase.signedOut);
    if (stored == null) return;
    // Kept until Identity confirms, so a sign-out while offline still ends the session there at the
    // next launch (security review L-1, 13 Dec 2026). Never used to sign in again.
    await store.setPreference(pendingSignOutKey, '${stored.organization}\n${stored.refreshToken}');
    final done = await identity.revoke(
      accessToken: access,
      refreshToken: stored.refreshToken,
      organization: stored.organization,
    );
    if (done) await store.setPreference(pendingSignOutKey, null);
  }

  /// Where a sign-out Identity has not confirmed yet waits: `organisation\nrefresh token`.
  static const pendingSignOutKey = 'pending-sign-out';

  /// At launch: finishes a sign-out that could not reach Identity last time.
  Future<void> retryPendingSignOut() async {
    final pending = await store.preference(pendingSignOutKey);
    if (pending == null) return;
    final cut = pending.indexOf('\n');
    if (cut <= 0) {
      await store.setPreference(pendingSignOutKey, null);
      return;
    }
    final done = await identity.revoke(
      organization: pending.substring(0, cut),
      refreshToken: pending.substring(cut + 1),
    );
    if (done) await store.setPreference(pendingSignOutKey, null);
  }

  /// Identity moved this session to another organisation: the next refresh uses it.
  Future<void> useOrganization(String organization) async {
    final stored = await store.read();
    if (stored == null) return;
    _organization = organization;
    await store.write(StoredSession(refreshToken: stored.refreshToken, organization: organization));
    await accessToken(forceRefresh: true);
    notifyListeners();
  }

  Future<bool> _refresh() {
    return _refreshing ??= _doRefresh().whenComplete(() => _refreshing = null);
  }

  Future<bool> _doRefresh() async {
    final generation = _generation;
    final stored = await store.read();
    if (stored == null) {
      _forget();
      return false;
    }
    final answer = await identity.refresh(stored.refreshToken, stored.organization);
    if (generation != _generation) {
      // Signed out meanwhile: forget the new tokens and end them at Identity too.
      final tokens = answer.tokens;
      if (tokens != null) {
        await identity.revoke(
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
          organization: tokens.organization,
        );
      }
      return false;
    }
    if (answer.tokens != null) {
      await _accept(answer.tokens!);
      return true;
    }
    if (answer.refusedOutright) {
      // Revoked, expired or reused: this device's session is over.
      _forget();
      await store.clear();
      if (phase == SessionPhase.signedIn) _set(SessionPhase.signedOut);
      return false;
    }
    // No answer: keep the stored session so the next try can still use it.
    return false;
  }

  Future<void> _accept(Tokens tokens) async {
    // The rotated refresh token is saved before anything uses the new access token, so a crash in
    // between can never leave the phone holding only the spent one.
    await store.write(StoredSession(refreshToken: tokens.refreshToken, organization: tokens.organization));
    _accessToken = tokens.accessToken;
    _expiresAt = tokens.expiresAt;
    _organization = tokens.organization;
  }

  void _forget() {
    offerPasskey = false;
    _accessToken = null;
    _expiresAt = null;
  }

  void _set(SessionPhase next) {
    phase = next;
    notifyListeners();
  }
}
