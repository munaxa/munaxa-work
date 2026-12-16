import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:munaxa_work/src/theme/theme.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';

import 'fake_backend.dart';
import 'tab_helper.dart';

/// Light, dark, or as the phone is set (owner, 8 Dec 2026), chosen on Me and kept on the phone.
void main() {
  setUpAll(() async {
    await initializeDateFormatting('en');
  });

  Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 6; i++) {
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
      await tester.pump(const Duration(milliseconds: 250));
    }
  }

  testWidgets('Dark on Me turns the app dark, Light back, Follow system follows the phone', (tester) async {
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
    tester.platformDispatcher.platformBrightnessTestValue = Brightness.light;
    final app = await FakeBackend().signedInApp();
    await tester.pumpWidget(MunaxaWorkApp(app: app));
    await tester.runAsync(app.start);
    await settle(tester);
    expect(Palette.dark, isFalse);

    await tester.tap(meButton);
    await settle(tester);
    await tester.scrollUntilVisible(find.text('Dark'), 200, scrollable: find.byType(Scrollable).first);
    await tester.drag(find.byType(Scrollable).first, const Offset(0, -200));
    await settle(tester);
    await tester.tap(find.text('Dark'));
    await settle(tester);
    expect([app.appearance, Palette.dark], ['dark', true]);
    final page =
        tester.widget<Scaffold>(find.byType(Scaffold).first).backgroundColor ??
        Theme.of(tester.element(find.text('Dark'))).scaffoldBackgroundColor;
    expect(page, Palette.page);

    await tester.tap(find.text('Follow system'));
    await settle(tester);
    expect(Palette.dark, isFalse);
    tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
    await settle(tester);
    expect(Palette.dark, isTrue);

    await tester.tap(find.text('Light'));
    await settle(tester);
    expect([app.appearance, Palette.dark], ['light', false]);
  });
}
