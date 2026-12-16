import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';
import 'package:munaxa_work/src/ui/widgets/waiting_bell.dart';

import 'fake_backend.dart';
import 'package:munaxa_work/src/ui/widgets/time_card.dart';

/// What waits for a manager shows in three places (owner, 8 Dec 2026): a number on the Team tab,
/// the bell on Home with its list, and the mark on the app icon.
void main() {
  setUpAll(() async {
    await initializeDateFormatting('en');
    await initializeDateFormatting('ar');
  });

  Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 6; i++) {
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
      await tester.pump();
    }
  }

  Future<FakeIconBadge> pumpManager(WidgetTester tester, {String? language}) async {
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final badge = FakeIconBadge();
    final app = await FakeBackend().signedInApp(language: language, iconBadge: badge);
    await tester.pumpWidget(MunaxaWorkApp(app: app));
    await tester.runAsync(app.start);
    await settle(tester);
    return badge;
  }

  Finder inList(String text) => find.descendant(of: find.byType(WaitingList), matching: find.text(text));

  Finder countOn(Finder where, String count) => find.descendant(
    of: where,
    matching: find.descendant(of: find.byType(Badge), matching: find.text(count)),
  );

  testWidgets('the Team tab, the bell and the app icon show what waits', (tester) async {
    final badge = await pumpManager(tester);

    expect(countOn(find.byType(GlassTabBar), '1'), findsOneWidget);
    expect(countOn(find.byType(WaitingBell), '1'), findsOneWidget);
    expect(badge.shown.last, 1);

    await tester.tap(find.byType(WaitingBell));
    await tester.pumpAndSettle();
    expect(inList('Waiting for you (1)'), findsOneWidget);
    expect(inList('See all'), findsOneWidget);

    await tester.tap(inList('See all'));
    await settle(tester);
    await tester.pumpAndSettle();
    expect(find.text('My team'), findsWidgets);
  });

  testWidgets('in Arabic the bell lists the same', (tester) async {
    await pumpManager(tester, language: 'ar');
    await tester.tap(find.byType(WaitingBell));
    await tester.pumpAndSettle();
    expect(inList('بانتظارك (1)'), findsOneWidget);
    expect(inList('عرض الكل'), findsOneWidget);
  });
}
