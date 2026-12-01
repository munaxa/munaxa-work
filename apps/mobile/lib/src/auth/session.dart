import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_web_auth_2/flutter_web_auth_2.dart';

import '../config.dart';
import 'identity_client.dart';
import 'pkce.dart';
import 'token_store.dart';

enum SessionPhase { starting, signedOut, signingIn, signedIn }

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
  }) : identity = identity ?? IdentityClient(config),
       _browser = browser ?? systemBrowserSignIn;

  final AppConfig config;
  final TokenStore store;
  final IdentityClient identity;
  final BrowserSignIn _browser;

  SessionPhase phase = SessionPhase.starting;

  /// Why the last sign-in did not finish: an Identity outcome or `failed`, `cancelled`, `offline`.
  String? lastError;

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
    final stored = await store.read();
    if (stored == null) {
      _set(SessionPhase.signedOut);
      return;
    }
    _organization = stored.organization;
    _set(SessionPhase.signedIn);
    unawaited(_refresh());
  }

  Future<void> signIn({String? organization}) async {
    if (phase == SessionPhase.signingIn) return;
    lastError = null;
    _set(SessionPhase.signingIn);
    final pkce = PkcePair.generate();
    final String address;
    try {
      address = await _browser(identity.authorizeUrl(pkce, organization: organization), config);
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

  /// Called when the API says the token is no longer good (401 that is not "no company").
  Future<String?> recoverFromUnauthorized() => accessToken(forceRefresh: true);

  Future<void> signOut() async {
    _generation++;
    final stored = await store.read();
    final access = _accessToken;
    _forget();
    await store.clear();
    _set(SessionPhase.signedOut);
    await identity.revoke(accessToken: access, refreshToken: stored?.refreshToken);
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
        await identity.revoke(accessToken: tokens.accessToken, refreshToken: tokens.refreshToken);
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
    _accessToken = null;
    _expiresAt = null;
  }

  void _set(SessionPhase next) {
    phase = next;
    notifyListeners();
  }
}
