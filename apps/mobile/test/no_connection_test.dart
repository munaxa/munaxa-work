import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:munaxa_work/src/app/app_state.dart';
import 'package:munaxa_work/src/theme/theme.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';
import 'package:munaxa_work/src/ui/widgets/common.dart';

import 'fake_backend.dart';

/// Owner, 13 Dec 2026: with the server out of reach the app still opens on what it last loaded, but
/// one "No connection" bar sits at the top (readable in light and dark) and nothing can be sent.
void main() {
  setUpAll(() async {
    await initializeDateFormatting('en');
    await initializeDateFormatting('ar');
  });

  tearDown(() => Palette.dark = false);

  Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 6; i++) {
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
      await tester.pump(const Duration(milliseconds: 250));
    }
  }

  Future<(FakeBackend, AppState)> pump(WidgetTester tester, {String? language}) async {
    final backend = FakeBackend();
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final app = await backend.signedInApp(language: language);
    await tester.pumpWidget(MunaxaWorkApp(app: app));
    await tester.runAsync(app.start);
    await settle(tester);
    return (backend, app);
  }

  Future<void> loseServer(WidgetTester tester, AppState app) async {
    await tester.runAsync(app.checkConnection);
    await settle(tester);
  }

  testWidgets('no connection: one bar at the top with the last update, the old bottom note gone', (tester) async {
    final (backend, app) = await pump(tester);
    expect(find.byType(ConnectionBar), findsNothing);
    backend.online = false;
    app.freshness.value++;
    await settle(tester);
    expect(app.serverReachable, isFalse);
    expect(find.byType(ConnectionBar), findsOneWidget);
    expect(find.text('No connection to Munaxa Work'), findsOneWidget);
    expect(find.textContaining('Last updated'), findsOneWidget);
    expect(find.text('No connection. Showing what was last loaded.'), findsNothing);
    // At the top of the screen.
    expect(tester.getTopLeft(find.byType(ConnectionBar)).dy, 0);
    // What was loaded stays readable.
    expect(find.text('Annual leave'), findsWidgets);
  });

  testWidgets('Testing switched off (gateway 503) counts as no connection too', (tester) async {
    final (backend, app) = await pump(tester);
    backend.workDown = true;
    await loseServer(tester, app);
    expect(find.byType(ConnectionBar), findsOneWidget);
  });

  testWidgets('nothing can be sent: punch and Ask for leave say why instead', (tester) async {
    final (backend, app) = await pump(tester);
    backend.online = false;
    await loseServer(tester, app);
    final punch = find.textContaining('Punch:');
    await tester.ensureVisible(punch);
    await tester.pump();
    await tester.tap(punch, warnIfMissed: false);
    await settle(tester);
    expect(find.text('Not available while there is no connection to Munaxa Work.'), findsOneWidget);
    expect(backend.punches, isEmpty);

    // The Leave tab, loaded while the server was there, stays readable but cannot send.
    backend.online = true;
    await tester.runAsync(app.checkConnection);
    await settle(tester);
    await tester.tap(find.text('Leave'));
    await settle(tester);
    backend.online = false;
    await loseServer(tester, app);
    expect(find.text('New request'), findsOneWidget);
    await tester.tap(find.text('New request'), warnIfMissed: false);
    await settle(tester);
    // No choice of request opens.
    expect(find.byType(BottomSheet), findsNothing);
  });

  testWidgets('when the server is back the bar goes and actions work again', (tester) async {
    final (backend, app) = await pump(tester);
    backend.online = false;
    await loseServer(tester, app);
    expect(find.byType(ConnectionBar), findsOneWidget);
    backend.online = true;
    await tester.tap(find.byType(ConnectionBar));
    await settle(tester);
    expect(app.serverReachable, isTrue);
    expect(find.byType(ConnectionBar), findsNothing);
    await tester.tap(find.text('Leave'));
    await settle(tester);
    expect(find.byType(OnlineOnly), findsWidgets);
    final gate = tester.widget<OnlineOnly>(find.byType(OnlineOnly).first);
    expect(find.descendant(of: find.byWidget(gate), matching: find.byType(AbsorbPointer)), findsNothing);
  });

  testWidgets('the bar is readable in dark mode and in Arabic', (tester) async {
    final (backend, app) = await pump(tester, language: 'ar');
    await app.setAppearance('dark');
    backend.online = false;
    await loseServer(tester, app);
    expect(find.text('لا يوجد اتصال بـ Munaxa Work'), findsOneWidget);
    final title = tester.widget<Text>(find.text('لا يوجد اتصال بـ Munaxa Work'));
    final bar = tester.widget<Material>(
      find.descendant(of: find.byType(ConnectionBar), matching: find.byType(Material)).first,
    );
    final ratio = _contrast(title.style!.color!, bar.color!);
    expect(ratio, greaterThan(4.5));
  });
}

double _contrast(Color a, Color b) {
  final la = a.computeLuminance();
  final lb = b.computeLuminance();
  final hi = la > lb ? la : lb;
  final lo = la > lb ? lb : la;
  return (hi + 0.05) / (lo + 0.05);
}
