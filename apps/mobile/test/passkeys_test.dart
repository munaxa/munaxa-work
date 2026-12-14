import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:munaxa_work/src/auth/identity_client.dart';
import 'package:munaxa_work/src/auth/passkey_device.dart';
import 'package:munaxa_work/src/auth/session.dart';
import 'package:munaxa_work/src/auth/token_store.dart';

import 'fake_backend.dart';

/// The phone's passkey sheet in tests: what it was handed, and what it answers.
class FakePasskeys extends PasskeyDevice {
  FakePasskeys({this.answer = const PasskeyResult.signed('{"id":"cred-1","type":"public-key","response":{}}')});

  PasskeyResult answer;
  final List<String> asked = [];

  @override
  bool get inApp => true;

  @override
  Future<PasskeyResult> create(String optionsJson) async {
    asked.add(optionsJson);
    return answer;
  }

  @override
  Future<PasskeyResult> get(String optionsJson) async {
    asked.add(optionsJson);
    return answer;
  }
}

http.Response _json(Object body, [int status = 200]) =>
    http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json'});

const _tokens = {'access_token': 'access-1', 'refresh_token': 'refresh-1', 'organization': 'org-1', 'expires_in': 300};

void main() {
  late List<http.Request> requests;
  late http.Response Function(http.Request request) answer;
  late FakePasskeys phone;
  late SessionController session;

  setUp(() {
    requests = [];
    phone = FakePasskeys();
    answer = (request) => switch (request.url.path) {
      '/api/auth/native/passkey/options' => _json({
        'handle': 'handle-1',
        'options': {'challenge': 'abc', 'rpId': 'id.test.munaxa.com'},
        'expires_in': 300,
      }),
      '/api/auth/native/passkey' => _json(_tokens),
      '/api/auth/native/password' => _json(_tokens),
      _ => _json({'error': 'not_found'}, 404),
    };
    session = SessionController(
      config: realConfig,
      store: MemoryTokenStore(),
      identity: IdentityClient(
        realConfig,
        httpClient: MockClient((request) async {
          requests.add(request);
          return answer(request);
        }),
      ),
      passkeys: phone,
    );
  });

  test('signs in with a passkey: the challenge to the phone, its answer to Identity', () async {
    await session.signInWithPasskey();

    expect(session.phase, SessionPhase.signedIn);
    expect(session.lastError, isNull);
    expect(jsonDecode(phone.asked.single), {'challenge': 'abc', 'rpId': 'id.test.munaxa.com'});
    final finish = jsonDecode(requests.last.body) as Map<String, Object?>;
    expect(requests.last.url.path, '/api/auth/native/passkey');
    expect(finish['handle'], 'handle-1');
    expect(finish['client_id'], realConfig.clientId);
    expect(finish['credential'], {'id': 'cred-1', 'type': 'public-key', 'response': {}});
    // Nothing to offer after a passkey sign-in.
    expect(session.offerPasskey, isFalse);
  });

  test('a closed passkey sheet is no error, and nothing goes to Identity', () async {
    phone.answer = const PasskeyResult.failed('cancelled');
    await session.signInWithPasskey();

    expect(session.phase, isNot(SessionPhase.signedIn));
    expect(session.lastError, isNull);
    expect(requests.map((r) => r.url.path), ['/api/auth/native/passkey/options']);
  });

  test('no Munaxa passkey on this phone says so', () async {
    phone.answer = const PasskeyResult.failed('none');
    await session.signInWithPasskey();
    expect(session.lastError, 'passkey_none');
  });

  test('passkeys switched off at Identity say so instead of a vague failure', () async {
    answer = (request) => _json({'error': 'not_found'}, 404);
    await session.signInWithPasskey();
    expect(session.lastError, 'passkey_off');
    expect(phone.asked, isEmpty);
  });

  test('a company that signs people in with a passkey refuses the right password with passkey_required', () async {
    answer = (request) => _json({'error': 'passkey_required'}, 400);
    await session.signInWithPassword('rana@example.com', 'right password');
    expect(session.lastError, 'passkey_required');
    expect(session.offerPasskey, isFalse);
  });

  test('a password sign-in marks the passkey offer (owner rule 4)', () async {
    await session.signInWithPassword('rana@example.com', 'right password');
    expect(session.phase, SessionPhase.signedIn);
    expect(session.offerPasskey, isTrue);
  });

  test('adds and removes passkeys through the account routes, with this phone as the client', () async {
    final identity = session.identity;
    answer = (request) => _json({'ok': true});
    await identity.newPasskeyOptions('access-1');
    await identity.addPasskey('access-1', handle: 'h', credential: {'id': 'x'});
    await identity.removePasskey('access-1', 'p-1');
    await identity.passkeys('access-1');

    expect(requests.map((r) => '${r.method} ${r.url.path}'), [
      'POST /api/auth/native/account/passkeys/options',
      'POST /api/auth/native/account/passkeys',
      'POST /api/auth/native/account/passkeys/remove',
      'GET /api/auth/native/account/passkeys',
    ]);
    expect(requests.every((r) => r.headers['authorization'] == 'Bearer access-1'), isTrue);
    expect(jsonDecode(requests[1].body), {'client_id': realConfig.clientId, 'handle': 'h', 'credential': {'id': 'x'}});
    expect(jsonDecode(requests[2].body), {'client_id': realConfig.clientId, 'id': 'p-1'});
    expect(requests[3].url.queryParameters['client_id'], realConfig.clientId);
  });
}
