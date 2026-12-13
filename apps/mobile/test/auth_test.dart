import 'package:flutter_test/flutter_test.dart';
import 'package:munaxa_work/src/auth/identity_client.dart';
import 'package:munaxa_work/src/auth/pkce.dart';
import 'package:munaxa_work/src/auth/session.dart';
import 'package:munaxa_work/src/auth/token_store.dart';
import 'package:munaxa_work/src/config.dart';

import 'fake_backend.dart';

void main() {
  group('the sign-in return link', () {
    final identity = IdentityClient(realConfig);
    final pkce = PkcePair.generate();
    String link(Map<String, String> query, {String host = 'work.test.munaxa.com'}) =>
        Uri.https(host, '/app/signed-in', query).toString();

    test('gives the code when state and issuer match', () {
      final answer = identity.readReturn(
        link({'code': 'c-1', 'state': pkce.state, 'iss': 'https://id.test.munaxa.com'}),
        pkce,
      );
      expect(answer.code, 'c-1');
    });

    test('refuses another state, another issuer, or another address', () {
      final iss = 'https://id.test.munaxa.com';
      expect(identity.readReturn(link({'code': 'c', 'state': 'other', 'iss': iss}), pkce).code, isNull);
      expect(
        identity
            .readReturn(link({'code': 'c', 'state': pkce.state, 'iss': 'https://evil.example'}), pkce)
            .code,
        isNull,
      );
      expect(identity.readReturn(link({'code': 'c', 'state': pkce.state}), pkce).code, isNull);
      expect(
        identity
            .readReturn(link({'code': 'c', 'state': pkce.state, 'iss': iss}, host: 'evil.example'), pkce)
            .code,
        isNull,
      );
      expect(identity.readReturn('munaxa-work://x?code=c&state=${pkce.state}&iss=$iss', pkce).code, isNull);
    });

    test('passes Identity\'s error through', () {
      final answer = identity.readReturn(
        link({'error': 'access_denied', 'state': pkce.state, 'iss': 'https://id.test.munaxa.com'}),
        pkce,
      );
      expect(answer.error, 'access_denied');
    });

    test('PKCE: a fresh verifier, state and S256 challenge every time', () {
      final a = PkcePair.generate();
      final b = PkcePair.generate();
      expect(a.verifier, isNot(b.verifier));
      expect(a.state, isNot(b.state));
      expect(a.verifier.length, greaterThanOrEqualTo(43));
      expect(a.challenge, isNot(contains('=')));
    });
  });

  group('the session', () {
    test('signs in through the browser and keeps only the refresh token on the phone', () async {
      final backend = FakeBackend();
      final store = MemoryTokenStore();
      late Uri opened;
      final app = backend.appWith(
        store,
        browser: (url, config) async {
          opened = url;
          return Uri.https('work.test.munaxa.com', '/app/signed-in', {
            'code': 'code-1',
            'state': url.queryParameters['state']!,
            'iss': 'https://id.test.munaxa.com',
          }).toString();
        },
      );
      await app.session.signIn();
      expect(opened.path, '/api/auth/native/authorize');
      expect(opened.queryParameters['code_challenge_method'], 'S256');
      expect(opened.queryParameters['client_id'], 'work-mobile');
      expect(opened.queryParameters['redirect_uri'], 'https://work.test.munaxa.com/app/signed-in');
      expect(app.session.phase, SessionPhase.signedIn);
      expect(store.session?.refreshToken, backend.currentRefresh);
      expect(await app.session.accessToken(), 'access-1');
    });

    test('signs in on the app\'s own form, sending the password only to Identity', () async {
      final backend = FakeBackend();
      final store = MemoryTokenStore();
      final app = backend.appWith(store);
      await app.session.signInWithPassword(' rania@example.test ', FakeBackend.password);
      expect(app.session.phase, SessionPhase.signedIn);
      expect(store.session?.refreshToken, backend.currentRefresh);
      expect(backend.formBodies.single, {
        'client_id': 'work-mobile',
        'identifier': 'rania@example.test',
        'password': FakeBackend.password,
      });
      // Only the refresh token is kept: never the password.
      expect([
        store.session?.refreshToken,
        store.session?.organization,
      ], isNot(contains(FakeBackend.password)));
      expect(backend.calls.where((call) => call.contains('/api/v1')), isEmpty);
    });

    test('a wrong password is refused with one message, and nothing is kept', () async {
      final backend = FakeBackend();
      final store = MemoryTokenStore();
      final app = backend.appWith(store);
      await app.session.signInWithPassword('rania@example.test', 'wrong');
      expect(app.session.phase, isNot(SessionPhase.signedIn));
      expect(app.session.lastError, 'invalid_credentials');
      expect(store.session, isNull);
    });

    test('asks for the two-step code, then signs in with the right one', () async {
      final backend = FakeBackend()..twoStep = true;
      final app = backend.appWith(MemoryTokenStore());
      await app.session.signInWithPassword('rania@example.test', FakeBackend.password);
      expect(app.session.step?.isTwoStep, isTrue);
      expect(app.session.phase, isNot(SessionPhase.signedIn));

      await app.session.submitTwoStep(code: '000000');
      expect(app.session.lastError, 'invalid_code');
      expect(app.session.step?.isTwoStep, isTrue);

      await app.session.submitTwoStep(code: FakeBackend.twoStepCode);
      expect(app.session.phase, SessionPhase.signedIn);
      expect(app.session.step, isNull);
      // The same device name on every step: Identity ties the challenge to it.
      expect(backend.userAgents.toSet(), hasLength(1));
      expect(backend.userAgents.first, startsWith('MunaxaWork/'));
    });

    test('the app refuses a Work address that is not https', () {
      expect(() => AppConfig.httpsOnly('http://work.test.munaxa.com'), throwsArgumentError);
      expect(AppConfig.httpsOnly('https://work.test.munaxa.com').host, 'work.test.munaxa.com');
    });

    test('the edge limit (429 with no error) reads as "wait, then try again"', () async {
      final backend = FakeBackend()..edgeLimited = true;
      final app = backend.appWith(MemoryTokenStore());
      await app.session.signInWithPassword('rania@example.test', FakeBackend.password);
      expect(app.session.lastError, 'slow_down');
      expect(app.session.retryAfterSeconds, 30);
    });

    test('no connection on the form says so', () async {
      final backend = FakeBackend(online: false);
      final app = backend.appWith(MemoryTokenStore());
      await app.session.signInWithPassword('rania@example.test', FakeBackend.password);
      expect(app.session.lastError, 'offline');
    });

    test('a sign-in return that does not match is refused', () async {
      final backend = FakeBackend();
      final app = backend.appWith(
        MemoryTokenStore(),
        browser: (url, config) async =>
            'https://work.test.munaxa.com/app/signed-in?code=x&state=forged&iss=https://id.test.munaxa.com',
      );
      await app.session.signIn();
      expect(app.session.phase, SessionPhase.signedOut);
      expect(backend.tokenCalls, 0);
    });

    test('refreshes once for many callers, and stores the rotated token first', () async {
      final backend = FakeBackend();
      final app = await backend.signedInApp();
      final store = app.store as MemoryTokenStore;
      final tokens = await Future.wait([
        app.session.accessToken(),
        app.session.accessToken(),
        app.session.accessToken(),
      ]);
      expect(tokens.toSet(), {'access-1'});
      expect(backend.tokenCalls, 1);
      expect(store.session?.refreshToken, backend.currentRefresh);
    });

    test('a refused refresh signs the phone out and forgets the session', () async {
      final backend = FakeBackend();
      final app = await backend.signedInApp();
      backend.currentRefresh = 'revoked-elsewhere';
      await app.session.restore();
      await Future<void>.delayed(Duration.zero);
      await app.session.accessToken();
      expect(app.session.phase, SessionPhase.signedOut);
      expect((app.store as MemoryTokenStore).session, isNull);
    });

    test('a sign-out while offline ends the session at Identity at the next launch (review L-1)', () async {
      final backend = FakeBackend();
      final app = await backend.signedInApp();
      final store = app.store as MemoryTokenStore;
      backend.online = false;
      await app.session.signOut();
      expect(app.session.phase, SessionPhase.signedOut);
      expect(store.session, isNull);
      expect(store.preferences[SessionController.pendingSignOutKey], isNotNull);

      backend.online = true;
      await app.session.retryPendingSignOut();
      expect(backend.calls, contains('POST /api/auth/native/revoke'));
      expect(store.preferences[SessionController.pendingSignOutKey], isNull);
    });

    test('no connection keeps the stored session for later', () async {
      final backend = FakeBackend(online: false);
      final app = await backend.signedInApp();
      await app.session.restore();
      expect(await app.session.accessToken(), isNull);
      expect(app.session.phase, SessionPhase.signedIn);
      expect((app.store as MemoryTokenStore).session, isNotNull);
    });

    test('sign out clears the phone and revokes at Identity', () async {
      final backend = FakeBackend();
      final app = await backend.signedInApp();
      await app.session.restore();
      await app.session.accessToken();
      await app.signOut();
      expect((app.store as MemoryTokenStore).session, isNull);
      expect(backend.calls, contains('POST /api/auth/native/revoke'));
      expect(app.session.phase, SessionPhase.signedOut);
    });
    test('signing out during a refresh never brings the session back', () async {
      final backend = FakeBackend();
      final app = await backend.signedInApp();
      final store = app.store as MemoryTokenStore;
      final refresh = app.session.accessToken(forceRefresh: true);
      await app.session.signOut();
      expect(await refresh, isNull);
      expect(store.session, isNull);
      expect(app.session.phase, SessionPhase.signedOut);
    });
  });
}
