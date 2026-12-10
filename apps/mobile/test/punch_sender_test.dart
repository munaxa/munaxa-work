import 'package:flutter_test/flutter_test.dart';
import 'package:munaxa_work/src/app/punch_sender.dart';

import 'fake_backend.dart';

/// No punching offline (owner, 10 Dec 2026): a punch is recorded only while the phone reaches the
/// server, and nothing waits on the phone to be sent later.
void main() {
  test('a punch with a connection is recorded at once, with a key and no phone time', () async {
    final backend = FakeBackend();
    final app = await backend.signedInApp();
    await app.session.restore();
    final result = await app.punches.punch('clock_out');
    expect(result.outcome, PunchOutcome.recorded);
    expect(backend.punches.single['kind'], 'clock_out');
    expect(backend.punches.single['clientKey'], matches(RegExp(r'^[a-f0-9]{32}$')));
    expect(backend.punches.single.containsKey('capturedOffline'), isFalse);
    expect(backend.punches.single.containsKey('reportedAt'), isFalse);
  });

  test('with no connection the punch is not recorded, and nothing is sent later', () async {
    final backend = FakeBackend();
    final app = await backend.signedInApp();
    await app.session.restore();
    await app.session.accessToken();
    backend.online = false;
    expect((await app.punches.punch('clock_in')).outcome, PunchOutcome.noConnection);

    backend.online = true;
    await app.loadProfile();
    expect(backend.punches, isEmpty);
  });

  test('outside the work area the punch is refused with the reason', () async {
    final backend = FakeBackend()
      ..locationRequired = true
      ..outsideArea = true;
    final app = await backend.signedInApp();
    await app.session.restore();
    final result = await app.punches.punch('clock_in');
    expect(result.outcome, PunchOutcome.refused);
    expect(result.reason, 'attendance.rejection.outside_work_site');
    expect(backend.punches, isEmpty);
  });

  test('punches an older version saved offline are thrown away, never sent', () async {
    final backend = FakeBackend();
    final app = await backend.signedInApp();
    await app.store.setPreference(
      'punch-queue',
      '[{"kind":"clock_in","clientKey":"abc","tappedAt":"2026-12-09T05:00:00Z"}]',
    );
    await app.start();
    await app.session.accessToken();
    expect(await app.store.preference('punch-queue'), isNull);
    expect(backend.punches, isEmpty);
  });
}
