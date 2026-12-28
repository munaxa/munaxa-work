// Pictures of the real screens with the real fonts, for review. Not run in CI:
//   flutter test --update-goldens --tags screenshots
@Tags(['screenshots'])
library;

import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:munaxa_work/src/auth/token_store.dart';
import 'package:munaxa_work/src/theme/theme.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';

import '../fake_backend.dart';

Future<void> _font(String family, List<String> files) async {
  final loader = FontLoader(family);
  for (final file in files) {
    loader.addFont(File(file).readAsBytes().then((b) => ByteData.view(b.buffer)));
  }
  await loader.load();
}

void main() {
  setUpAll(() async {
    await initializeDateFormatting('en');
    await initializeDateFormatting('ar');
    await _font('Sora', ['assets/fonts/sora_variable.ttf']);
    await _font('Inter', ['assets/fonts/inter_variable.ttf']);
    await _font('IBMPlexSansArabic', [
      'assets/fonts/ibm_plex_sans_arabic_regular.ttf',
      'assets/fonts/ibm_plex_sans_arabic_semi_bold.ttf',
      'assets/fonts/ibm_plex_sans_arabic_bold.ttf',
    ]);
    final flutterRoot = Platform.environment['FLUTTER_ROOT'] ?? '/opt/flutter-sdk/flutter';
    await _font('MaterialIcons', ['$flutterRoot/bin/cache/artifacts/material_fonts/MaterialIcons-Regular.otf']);
  });

  Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 6; i++) {
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 30)));
      await tester.pump();
    }
  }

  Future<void> shot(
    WidgetTester tester,
    String name, {
    String? language,
    String? tab,
    double textScale = 1,
    Size size = const Size(390, 844),
    String? open,
    String? then,
    bool signedOut = false,
    bool twoStep = false,
    bool offline = false,
    bool dark = false,
  }) async {
    tester.view.physicalSize = size * 2;
    tester.view.devicePixelRatio = 2;
    tester.platformDispatcher.textScaleFactorTestValue = textScale;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    final backend = FakeBackend()..twoStep = twoStep;
    final app = signedOut ? backend.appWith(MemoryTokenStore()) : await backend.signedInApp(language: language);
    if (signedOut && language != null) await app.setLanguage(language);
    if (dark) {
      await app.setAppearance('dark');
      addTearDown(() => Palette.dark = false);
    }
    await tester.pumpWidget(MunaxaWorkApp(app: app));
    await tester.runAsync(app.start);
    await settle(tester);
    if (tab != null) {
      // Me is the You tab (owner, 16 Dec 2026).
      await tester.tap(tab == 'Me' || tab == 'حسابي' ? find.byKey(const Key('tab-me')).first : find.text(tab).last);
      await settle(tester);
      await tester.pump(const Duration(seconds: 1));
    }
    if (open != null) {
      await tester.ensureVisible(find.text(open));
      await settle(tester);
      await tester.tap(find.text(open));
      await settle(tester);
      await tester.pump(const Duration(seconds: 1));
      await tester.pump(const Duration(seconds: 1));
    }
    if (then != null) {
      await tester.tap(find.text(then).first);
      await settle(tester);
      await tester.pump(const Duration(seconds: 1));
    }
    if (twoStep) {
      await tester.enterText(find.byType(TextField).at(0), 'rania@example.test');
      await tester.enterText(find.byType(TextField).at(1), FakeBackend.password);
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await settle(tester);
      await tester.pump(const Duration(seconds: 1));
    }
    if (offline) {
      backend.online = false;
      await tester.runAsync(app.checkConnection);
      await settle(tester);
    }
    await expectLater(find.byType(MunaxaWorkApp), matchesGoldenFile('shots/$name.png'));
  }

  testWidgets('home', (t) => shot(t, 'home'));
  testWidgets('home-ar', (t) => shot(t, 'home-ar', language: 'ar'));
  testWidgets('leave', (t) => shot(t, 'leave', tab: 'Leave'));
  testWidgets('pay', (t) => shot(t, 'pay', tab: 'Pay'));
  testWidgets('team', (t) => shot(t, 'team', tab: 'Team'));
  testWidgets('me', (t) => shot(t, 'me', tab: 'Me'));
  testWidgets('home-large-text', (t) => shot(t, 'home-large-text', textScale: 2, size: const Size(360, 640)));
  testWidgets(
    'leave-large-text',
    (t) => shot(t, 'leave-large-text', tab: 'Leave', textScale: 2, size: const Size(360, 640)),
  );
  testWidgets('me-large-text', (t) => shot(t, 'me-large-text', tab: 'Me', textScale: 2, size: const Size(360, 640)));
  testWidgets(
    'attendance-large-text',
    (t) => shot(t, 'attendance-large-text', open: 'My attendance', textScale: 2, size: const Size(360, 640)),
  );
  testWidgets('attendance', (t) => shot(t, 'attendance', open: 'My attendance'));
  testWidgets('payslip', (t) => shot(t, 'payslip', tab: 'Pay', open: 'See the details'));
  testWidgets(
    'payslip-large-text',
    (t) => shot(t, 'payslip-large-text', tab: 'Pay', open: 'See the details', textScale: 2, size: const Size(360, 640)),
  );
  testWidgets('payslip-ar', (t) => shot(t, 'payslip-ar', language: 'ar', tab: 'الراتب', open: 'عرض التفاصيل'));
  testWidgets('ask-leave', (t) => shot(t, 'ask-leave', open: 'Ask for leave'));
  // Owner pick, 2 Dec 2026 (P1): Home's clock card on the map, cards, requests; Me's new screens.
  testWidgets('home-full', (t) => shot(t, 'home-full', size: const Size(390, 1400)));
  testWidgets('home-full-ar', (t) => shot(t, 'home-full-ar', language: 'ar', size: const Size(390, 1400)));
  testWidgets('ask-letter', (t) => shot(t, 'ask-letter', open: 'Ask for a letter'));
  testWidgets('ask-letter-ar', (t) => shot(t, 'ask-letter-ar', language: 'ar', open: 'طلب خطاب'));
  testWidgets('all-requests', (t) => shot(t, 'all-requests', open: 'See all'));
  testWidgets('me-full', (t) => shot(t, 'me-full', tab: 'Me', size: const Size(390, 1200)));
  testWidgets(
    'my-profile-personal',
    (t) => shot(t, 'my-profile-personal', tab: 'Me', open: 'My profile', then: 'Personal', size: const Size(390, 1000)),
  );
  testWidgets(
    'my-profile-personal-ar',
    (t) => shot(
      t,
      'my-profile-personal-ar',
      language: 'ar',
      tab: 'حسابي',
      open: 'ملفي الشخصي',
      then: 'شخصي',
      size: const Size(390, 1000),
    ),
  );
  testWidgets(
    'my-profile-job',
    (t) => shot(t, 'my-profile-job', tab: 'Me', open: 'My profile', then: 'Job', size: const Size(390, 1000)),
  );
  testWidgets(
    'my-profile-job-ar',
    (t) => shot(
      t,
      'my-profile-job-ar',
      language: 'ar',
      tab: 'حسابي',
      open: 'ملفي الشخصي',
      then: 'الوظيفة',
      size: const Size(390, 1000),
    ),
  );
  testWidgets(
    'my-profile-bank',
    (t) => shot(t, 'my-profile-bank', tab: 'Me', open: 'My profile', then: 'Bank', size: const Size(390, 1000)),
  );
  testWidgets(
    'my-profile-bank-ar',
    (t) => shot(
      t,
      'my-profile-bank-ar',
      language: 'ar',
      tab: 'حسابي',
      open: 'ملفي الشخصي',
      then: 'البنك',
      size: const Size(390, 1000),
    ),
  );
  testWidgets(
    'my-profile-background',
    (t) => shot(
      t,
      'my-profile-background',
      tab: 'Me',
      open: 'My profile',
      then: 'Background',
      size: const Size(390, 1000),
    ),
  );
  testWidgets(
    'my-profile-background-ar',
    (t) => shot(
      t,
      'my-profile-background-ar',
      language: 'ar',
      tab: 'حسابي',
      open: 'ملفي الشخصي',
      then: 'المؤهلات',
      size: const Size(390, 1000),
    ),
  );
  testWidgets(
    'my-profile-job-dark',
    (t) => shot(
      t,
      'my-profile-job-dark',
      tab: 'Me',
      open: 'My profile',
      then: 'Job',
      size: const Size(390, 1000),
      dark: true,
    ),
  );
  testWidgets('my-letters', (t) => shot(t, 'my-letters', tab: 'Me', open: 'My letters'));
  testWidgets('my-letters-ar', (t) => shot(t, 'my-letters-ar', language: 'ar', tab: 'حسابي', open: 'خطاباتي'));
  testWidgets('devices', (t) => shot(t, 'devices', tab: 'Me', open: 'Where I am signed in'));
  testWidgets('devices-ar', (t) => shot(t, 'devices-ar', language: 'ar', tab: 'حسابي', open: 'أين سجّلت الدخول'));
  testWidgets('change-password', (t) => shot(t, 'change-password', tab: 'Me', open: 'Change password'));
  testWidgets(
    'home-large-text-cards',
    (t) => shot(t, 'home-large-text-cards', textScale: 2, size: const Size(360, 1800)),
  );
  testWidgets('sign-in', (t) => shot(t, 'sign-in', signedOut: true));
  testWidgets('sign-in-ar', (t) => shot(t, 'sign-in-ar', signedOut: true, language: 'ar'));
  testWidgets('two-step', (t) => shot(t, 'two-step', signedOut: true, twoStep: true));
  testWidgets(
    'sign-in-large-text',
    (t) => shot(t, 'sign-in-large-text', signedOut: true, textScale: 2, size: const Size(360, 640)),
  );
  // One "No connection" bar at the top, light and dark, English and Arabic (owner, 13 Dec 2026).
  testWidgets('no-connection', (t) => shot(t, 'no-connection', offline: true));
  testWidgets('no-connection-dark', (t) => shot(t, 'no-connection-dark', offline: true, dark: true));
  testWidgets('no-connection-ar', (t) => shot(t, 'no-connection-ar', language: 'ar', offline: true));
  testWidgets(
    'no-connection-ar-dark',
    (t) => shot(t, 'no-connection-ar-dark', language: 'ar', offline: true, dark: true),
  );
  testWidgets('no-connection-leave', (t) => shot(t, 'no-connection-leave', tab: 'Leave', offline: true));
  testWidgets(
    'no-connection-leave-dark',
    (t) => shot(t, 'no-connection-leave-dark', tab: 'Leave', offline: true, dark: true),
  );
  testWidgets('request-chooser', (t) => shot(t, 'request-chooser', tab: 'Leave', open: 'New request'));
  testWidgets(
    'request-chooser-ar',
    (t) => shot(t, 'request-chooser-ar', language: 'ar', tab: 'الإجازات', open: 'طلب جديد'),
  );
}
