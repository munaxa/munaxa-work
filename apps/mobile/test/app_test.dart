import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:munaxa_work/src/auth/token_store.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';

import 'fake_backend.dart';

void main() {
  setUpAll(() async {
    await initializeDateFormatting('en');
    await initializeDateFormatting('ar');
  });

  Future<void> pumpApp(
    WidgetTester tester,
    FakeBackend backend, {
    String? language,
    MemoryTokenStore? store,
  }) async {
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final app = store == null ? await backend.signedInApp(language: language) : backend.appWith(store);
    await tester.pumpWidget(MunaxaWorkApp(app: app));
    await tester.runAsync(app.start);
    for (var i = 0; i < 5; i++) {
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
      await tester.pump();
    }
  }

  testWidgets('signed out: the sign-in screen, in English and Arabic', (tester) async {
    await pumpApp(tester, FakeBackend(), store: MemoryTokenStore());
    expect(find.text('Sign in with Munaxa'), findsOneWidget);
    await tester.tap(find.text('العربية'));
    await tester.pump();
    expect(find.text('تسجيل الدخول عبر Munaxa'), findsOneWidget);
  });

  testWidgets('Home greets the person and clocks them out', (tester) async {
    final backend = FakeBackend();
    await pumpApp(tester, backend);
    expect(find.text('Hello, Rania'), findsOneWidget);
    expect(find.text('Clock out'), findsOneWidget);
    expect(find.text('08:00 to 16:00'), findsOneWidget);
    expect(find.textContaining('1 waiting for you'), findsOneWidget);
    expect(find.text('Team'), findsOneWidget);

    await tester.tap(find.text('Clock out'));
    for (var i = 0; i < 5; i++) {
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
      await tester.pump();
    }
    expect(backend.punches.single['kind'], 'clock_out');
    expect(find.text('Clock in'), findsOneWidget);
  });

  testWidgets('Arabic lays the app out right to left and keeps Munaxa in Latin', (tester) async {
    await pumpApp(tester, FakeBackend(), language: 'ar');
    expect(find.text('مرحبًا، رانيا'), findsOneWidget);
    expect(find.text('Munaxa Work'), findsOneWidget);
    final direction = Directionality.of(tester.element(find.text('مرحبًا، رانيا')));
    expect(direction, TextDirection.rtl);
  });

  testWidgets('a manager approves from the Team tab', (tester) async {
    final backend = FakeBackend();
    await pumpApp(tester, backend);
    await tester.tap(find.text('Team'));
    for (var i = 0; i < 5; i++) {
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
      await tester.pump();
    }
    expect(find.text('Omar Saleh'), findsOneWidget);
    await tester.tap(find.text('Approve'));
    for (var i = 0; i < 5; i++) {
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
      await tester.pump();
    }
    expect(backend.decisions.single, {'decision': 'approved', 'expectedVersion': 2});
  });

  testWidgets('Pay shows the net amount exactly as computed', (tester) async {
    await pumpApp(tester, FakeBackend());
    await tester.tap(find.text('Pay'));
    for (var i = 0; i < 5; i++) {
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
      await tester.pump();
    }
    expect(find.text('JOD 1,184.500'), findsOneWidget);
  });

  testWidgets('an account in no company is told so', (tester) async {
    await pumpApp(tester, FakeBackend(noCompany: true));
    expect(find.textContaining('not in a Munaxa Work company'), findsOneWidget);
  });

  testWidgets('with fingerprint or face sign-in on, the app opens only after the check', (tester) async {
    final backend = FakeBackend();
    final lock = FakeLock(pass: false);
    final store = MemoryTokenStore()
      ..session = StoredSession(refreshToken: backend.currentRefresh, organization: 'org-1')
      ..preferences['app-lock'] = 'on';
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final app = backend.appWith(store, lock: lock);
    await tester.pumpWidget(MunaxaWorkApp(app: app));
    await tester.runAsync(app.start);
    for (var i = 0; i < 5; i++) {
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
      await tester.pump();
    }
    expect(find.text('Welcome back'), findsOneWidget);
    expect(find.text('Hello, Rania'), findsNothing);

    lock.pass = true;
    await tester.tap(find.text('Use fingerprint or face'));
    for (var i = 0; i < 5; i++) {
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
      await tester.pump();
    }
    expect(find.text('Hello, Rania'), findsOneWidget);
  });

  testWidgets('"Sign in with my password instead" returns to the sign-in screen', (tester) async {
    final backend = FakeBackend();
    final store = MemoryTokenStore()
      ..session = StoredSession(refreshToken: backend.currentRefresh, organization: 'org-1')
      ..preferences['app-lock'] = 'on';
    final app = backend.appWith(store, lock: FakeLock(pass: false));
    await tester.pumpWidget(MunaxaWorkApp(app: app));
    await tester.runAsync(app.start);
    for (var i = 0; i < 5; i++) {
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
      await tester.pump();
    }
    await tester.tap(find.text('Sign in with my password instead'));
    for (var i = 0; i < 5; i++) {
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
      await tester.pump();
    }
    expect(find.text('Sign in with Munaxa'), findsOneWidget);
    expect(store.session, isNull);
  });
}
