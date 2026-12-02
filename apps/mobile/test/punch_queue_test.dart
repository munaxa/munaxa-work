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

  test('a waiting punch the server refuses is dropped, and the reason is kept to show once', () async {
    final backend = FakeBackend();
    final app = await backend.signedInApp();
    await app.session.restore();
    await app.session.accessToken();
    backend.online = false;
    await app.punches.punch('clock_in');
    backend
      ..online = true
      ..locationRequired = true
      ..outsideArea = true;
    expect(await app.punches.flush(), 1);
    expect(app.punches.pending, isEmpty);
    expect(app.punches.takeRefusal(), 'attendance.rejection.outside_work_site');
    expect(app.punches.takeRefusal(), isNull);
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

  test('a session that ends on its own also drops its unsent punches and its lock', () async {
    final backend = FakeBackend();
    final app = await backend.signedInApp();
    await app.start();
    await app.session.accessToken();
    backend.online = false;
    await app.punches.punch('clock_in');
    app.lockEnabled = true;
    expect(app.punches.pending, hasLength(1));

    // Revoked elsewhere: the next refresh is refused and the phone is signed out.
    backend.online = true;
    backend.currentRefresh = 'revoked-elsewhere';
    await app.session.accessToken(forceRefresh: true);
    await Future<void>.delayed(Duration.zero);

    expect(app.punches.pending, isEmpty);
    expect(app.lockEnabled, isFalse);
    final again = PunchQueue(store: app.store, api: app.api);
    await again.load();
    expect(again.pending, isEmpty);
  });
}
