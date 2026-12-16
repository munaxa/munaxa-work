import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:munaxa_work/src/auth/token_store.dart';
import 'package:munaxa_work/src/l10n/strings.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';

import 'fake_backend.dart';
import 'punch_helper.dart';
import 'tab_helper.dart';

void main() {
  setUpAll(() async {
    await initializeDateFormatting('en');
    await initializeDateFormatting('ar');
  });

  Future<void> pumpApp(WidgetTester tester, FakeBackend backend, {String? language, MemoryTokenStore? store}) async {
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
    expect(find.text('Work email'), findsOneWidget);
    expect(find.text('Sign in with Microsoft or Google'), findsOneWidget);
    expect(find.bySemanticsLabel(RegExp('Munaxa Work')), findsWidgets);
    await tester.tap(find.text('العربية'));
    await tester.pump();
    expect(find.text('البريد الإلكتروني للعمل'), findsOneWidget);
    // The brand is artwork, never translated (owner rule, 1 Dec).
    expect(find.bySemanticsLabel(RegExp('Munaxa Work')), findsWidgets);
  });

  // Store rule (ADR-0101): no company sign-in button on iPhone until Universal Links are set up,
  // because the browser could not hand the sign-in back to the app.
  testWidgets('iPhone: no "Sign in with Microsoft or Google" until Universal Links exist', (tester) async {
    debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
    try {
      await pumpApp(tester, FakeBackend(), store: MemoryTokenStore());
      expect(find.text('Work email'), findsOneWidget);
      expect(find.text('Sign in with Microsoft or Google'), findsNothing);
    } finally {
      debugDefaultTargetPlatformOverride = null;
    }
  });

  testWidgets('Home greets the person and clocks them out', (tester) async {
    final backend = FakeBackend();
    await pumpApp(tester, backend);
    expect(find.text('Hello, Rania'), findsOneWidget);
    expect(find.text('Punch: End work'), findsOneWidget);
    // No shift line on the time card (owner test, 16 Dec 2026).
    expect(find.textContaining('08:00 to 16:00'), findsNothing);
    expect(find.textContaining('1 waiting for you'), findsOneWidget);
    expect(find.text('Team'), findsOneWidget);

    await punchFor(tester, 'End work');
    for (var i = 0; i < 5; i++) {
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
      await tester.pump();
    }
    expect(backend.punches.single['kind'], 'clock_out');
    expect(find.text('Punch: Start work'), findsOneWidget);
  });

  testWidgets('every punch says what it is for: here, out on hourly leave (owner ask, 6 Dec 2026)', (tester) async {
    final backend = FakeBackend();
    await pumpApp(tester, backend);

    // The likely one is on the big button; ••• beside it lists all eight (owner, 16 Dec 2026).
    await tester.tap(find.byKey(const Key('punch-more')));
    await tester.pumpAndSettle();
    expect(find.text('What is this punch for?'), findsOneWidget);
    for (final label in [
      'Start work',
      'End work',
      'Start break',
      'End break',
      'Out on hourly leave',
      'Back from hourly leave',
      'Start overtime',
      'End overtime',
    ]) {
      expect(find.text(label), findsOneWidget);
    }
    await tester.tap(find.text('Out on hourly leave'));
    await tester.pumpAndSettle();
    await punchFor(tester, 'Out on hourly leave');
    for (var i = 0; i < 5; i++) {
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
      await tester.pump();
    }
    expect(backend.punches.single['kind'], 'clock_out');
    expect(backend.punches.single['purpose'], 'hourly_leave');
    expect(tester.takeException(), isNull);
  });

  testWidgets('signs in on the app’s own screens: email and password, then the two-step code', (tester) async {
    final backend = FakeBackend()..twoStep = true;
    final store = MemoryTokenStore();
    await pumpApp(tester, backend, store: store);
    Future<void> settle() async {
      for (var i = 0; i < 6; i++) {
        await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
        await tester.pump(const Duration(milliseconds: 250));
      }
    }

    await tester.tap(find.text('Sign in'));
    await tester.pump();
    expect(find.text('Enter your email and password.'), findsOneWidget);

    await tester.enterText(find.byType(TextField).at(0), 'rania@example.test');
    await tester.enterText(find.byType(TextField).at(1), 'wrong');
    await tester.tap(find.text('Sign in'));
    await settle();
    expect(find.textContaining('do not match'), findsOneWidget);

    await tester.enterText(find.byType(TextField).at(1), FakeBackend.password);
    await tester.tap(find.text('Sign in'));
    await settle();
    expect(find.text('Two-step sign-in'), findsOneWidget);

    // Six digits submit on their own.
    await tester.enterText(find.byType(TextField), FakeBackend.twoStepCode);
    await settle();
    expect(store.session?.refreshToken, backend.currentRefresh);
    expect(find.text('Two-step sign-in'), findsNothing);
  });

  testWidgets('Arabic lays the app out right to left and keeps Munaxa in Latin', (tester) async {
    final semantics = tester.ensureSemantics();
    await pumpApp(tester, FakeBackend(), language: 'ar');
    expect(find.text('مرحبًا، رانيا'), findsOneWidget);
    // The Munaxa mark on the time card, the same in every language, named in Latin letters for
    // screen readers.
    expect(find.bySemanticsLabel(RegExp('Munaxa Work')), findsWidgets);
    final direction = Directionality.of(tester.element(find.text('مرحبًا، رانيا')));
    expect(direction, TextDirection.rtl);
    semantics.dispose();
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
    expect(find.text('Work email'), findsOneWidget);
    expect(store.session, isNull);
  });

  for (final language in ['en', 'ar']) {
    testWidgets('every tab fits on a small phone with very large text ($language)', (tester) async {
      tester.view.physicalSize = const Size(360 * 3, 640 * 3);
      tester.view.devicePixelRatio = 3;
      tester.platformDispatcher.textScaleFactorTestValue = 2;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      final app = await FakeBackend().signedInApp(language: language);
      await tester.pumpWidget(MunaxaWorkApp(app: app));
      await tester.runAsync(app.start);
      Future<void> settle() async {
        for (var i = 0; i < 5; i++) {
          await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
          await tester.pump(const Duration(milliseconds: 300));
        }
      }

      await settle();
      expect(tester.takeException(), isNull);
      for (var tab = 1; tab < 4; tab++) {
        await tester.tap(tabButton(tab));
        await settle();
        expect(tester.takeException(), isNull, reason: 'tab $tab');
      }
      // Me opens from my picture at the top right (owner, 16 Dec 2026: no Me tab).
      await tester.tap(meButton);
      await settle();
      expect(tester.takeException(), isNull, reason: 'me');
      await tester.tap(find.byKey(const Key('me-done')));
      await settle();

      // The screens opened from the tabs: my attendance, asking for leave, a payslip.
      final s = S.of(language);
      Future<void> openAndBack(String tab, Finder target, String reason) async {
        await tester.tap(tabButton(tab == 'home' ? 0 : 2));
        await settle();
        await showMiddle(tester, target);
        await settle();
        await tester.tap(target);
        await settle();
        expect(find.byType(BackButton), findsOneWidget, reason: reason);
        expect(tester.takeException(), isNull, reason: reason);
        await tester.tap(find.byType(BackButton));
        await settle();
      }

      await openAndBack('home', find.text(s.myAttendance), 'attendance');
      await openAndBack('pay', find.text(s.seeDetails), 'payslip');
      await tester.tap(tabButton(0));
      await settle();
      await showMiddle(tester, find.text(s.askForLeave));
      await settle();
      await tester.tap(find.text(s.askForLeave));
      await settle();
      expect(find.text(s.typeOfLeave), findsOneWidget);
      expect(tester.takeException(), isNull, reason: 'ask for leave');
    });
  }

  for (final language in ['en', 'ar']) {
    testWidgets('every tab meets the Android and iPhone accessibility guidelines ($language)', (tester) async {
      final handle = tester.ensureSemantics();
      tester.view.physicalSize = const Size(390 * 3, 844 * 3);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final app = await FakeBackend().signedInApp(language: language);
      await tester.pumpWidget(MunaxaWorkApp(app: app));
      await tester.runAsync(app.start);
      Future<void> settle() async {
        for (var i = 0; i < 5; i++) {
          await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
          await tester.pump(const Duration(milliseconds: 300));
        }
      }

      await settle();
      for (var tab = 0; tab < 5; tab++) {
        // The last round is Me, opened from my picture (owner, 16 Dec 2026: no Me tab).
        await tester.tap(tab < 4 ? tabButton(tab) : meButton);
        await settle();
        await expectLater(tester, meetsGuideline(androidTapTargetGuideline), reason: 'tab $tab');
        await expectLater(tester, meetsGuideline(iOSTapTargetGuideline), reason: 'tab $tab');
        await expectLater(tester, meetsGuideline(labeledTapTargetGuideline), reason: 'tab $tab');
        await expectLater(tester, meetsGuideline(textContrastGuideline), reason: 'tab $tab');
      }
      handle.dispose();
    });
  }
}
