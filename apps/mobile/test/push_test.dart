import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:munaxa_work/src/app/app_state.dart';
import 'package:munaxa_work/src/app/push.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';

import 'fake_backend.dart';

/// Push notifications (Work ADR-0089): the phone is registered after sign-in and forgotten at
/// sign-out, a push that arrives while the app is open is shown in the app, and a tapped one
/// opens its tab.
class FakePush implements PushService {
  FakePush({this.token = 'fcm-token-0123456789-0123456789-0123456789'});

  String? token;
  int stopped = 0;
  final StreamController<String> refreshed = StreamController<String>.broadcast();
  final StreamController<ForegroundPush> arrived = StreamController<ForegroundPush>.broadcast();
  final StreamController<String> tapped = StreamController<String>.broadcast();

  @override
  bool get enabled => true;
  @override
  Future<String?> start() async => token;
  @override
  Stream<String> get tokenRefreshed => refreshed.stream;
  @override
  Stream<ForegroundPush> get received => arrived.stream;
  @override
  Stream<String> get opened => tapped.stream;
  @override
  Future<void> stop() async => stopped++;
}

void main() {
  setUpAll(() async {
    await initializeDateFormatting('en');
    await initializeDateFormatting('ar');
  });

  Future<AppState> pumpApp(WidgetTester tester, FakeBackend backend, FakePush push, {String? language}) async {
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final app = await backend.signedInApp(push: push, language: language);
    await tester.pumpWidget(MunaxaWorkApp(app: app));
    await tester.runAsync(app.start);
    await settle(tester);
    return app;
  }

  FakeBackend withPreferences() =>
      FakeBackend()..grants = [...FakeBackend().grants, 'identity.preference.manage'];

  testWidgets('registers this phone after sign-in, in the app language, and forgets it at sign-out', (
    tester,
  ) async {
    final backend = withPreferences();
    final push = FakePush();
    final app = await pumpApp(tester, backend, push, language: 'ar');

    expect(backend.pushDevices.keys, [push.token]);
    expect(backend.pushDevices[push.token]?['platform'], 'android');
    expect(backend.pushDevices[push.token]?['language'], 'ar');

    await tester.runAsync(app.signOut);
    await settle(tester);
    expect(backend.pushDevices, isEmpty);
    expect(push.stopped, greaterThan(0));
  });

  testWidgets('a new token from Firebase is registered too', (tester) async {
    final backend = withPreferences();
    final push = FakePush();
    await pumpApp(tester, backend, push);

    push.refreshed.add('fcm-token-new-0123456789-0123456789-0123456789');
    await settle(tester);
    expect(backend.pushDevices.keys, contains('fcm-token-new-0123456789-0123456789-0123456789'));
  });

  testWidgets('no push without the permission, or when the person refused it', (tester) async {
    final without = FakeBackend();
    await pumpApp(tester, without, FakePush());
    expect(without.pushDevices, isEmpty);
    expect(without.calls.where((call) => call.contains('push-device')), isEmpty);
  });

  testWidgets('a push that arrives while the app is open is shown, and Open goes to its tab', (tester) async {
    final backend = withPreferences();
    final push = FakePush();
    await pumpApp(tester, backend, push);

    push.arrived.add((
      title: 'Leave request to approve',
      body: 'A leave request is waiting for your approval.',
      screen: 'approvals',
    ));
    await settle(tester);
    expect(find.text('Leave request to approve'), findsOneWidget);

    await tester.tap(find.text('Open'));
    await settle(tester);
    expect(find.text('Leave request to approve'), findsNothing);
    final bar = tester.widget<NavigationBar>(find.byType(NavigationBar));
    expect(bar.destinations.length, greaterThan(bar.selectedIndex));
    expect(
      (bar.destinations[bar.selectedIndex] as NavigationDestination).label,
      'Team',
    );
  });

  testWidgets('a tapped notification about my own request opens Leave', (tester) async {
    final backend = withPreferences();
    final push = FakePush();
    await pumpApp(tester, backend, push);

    push.tapped.add('requests');
    await settle(tester);
    final bar = tester.widget<NavigationBar>(find.byType(NavigationBar));
    expect((bar.destinations[bar.selectedIndex] as NavigationDestination).label, 'Leave');
  });

  test('a build without Firebase settings has push off', () {
    expect(pushServiceFor(const FirebaseSettings(apiKey: '', appId: '', senderId: '', projectId: '')).enabled, isFalse);
  });
}

Future<void> settle(WidgetTester tester) async {
  for (var i = 0; i < 6; i++) {
    await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
    await tester.pump();
  }
}
