import 'package:flutter_test/flutter_test.dart';
import 'package:munaxa_work/src/app/punch_queue.dart';

import 'fake_backend.dart';

void main() {
  test('a punch with a connection is recorded at once, with a key and the tap time', () async {
    final backend = FakeBackend();
    final app = await backend.signedInApp();
    await app.session.restore();
    final result = await app.punches.punch('clock_out');
    expect(result.outcome, PunchOutcome.recorded);
    expect(backend.punches.single['kind'], 'clock_out');
    expect(backend.punches.single['clientKey'], matches(RegExp(r'^[a-f0-9]{32}$')));
    expect(backend.punches.single.containsKey('capturedOffline'), isFalse);
  });

  test('offline punches wait on the phone and are sent in order later, marked offline', () async {
    final backend = FakeBackend();
    final app = await backend.signedInApp();
    await app.session.restore();
    await app.session.accessToken();
    backend.online = false;
    expect((await app.punches.punch('clock_out')).outcome, PunchOutcome.savedOffline);
    expect((await app.punches.punch('clock_in')).outcome, PunchOutcome.savedOffline);
    expect(app.punches.pending.map((p) => p.kind), ['clock_out', 'clock_in']);

    // Survives the app closing.
    final again = PunchQueue(store: app.store, api: app.api);
    await again.load();
    expect(again.pending, hasLength(2));

    backend.online = true;
    expect(await again.flush(), 2);
    expect(backend.punches.map((p) => p['kind']), ['clock_out', 'clock_in']);
    expect(backend.punches.every((p) => p['capturedOffline'] == true), isTrue);
    expect(again.pending, isEmpty);
  });

  test('signing out drops unsent punches', () async {
    final backend = FakeBackend();
    final app = await backend.signedInApp();
    await app.session.restore();
    backend.online = false;
    await app.punches.punch('clock_in');
    backend.online = true;
    await app.signOut();
    final again = PunchQueue(store: app.store, api: app.api);
    await again.load();
    expect(again.pending, isEmpty);
  });
}
