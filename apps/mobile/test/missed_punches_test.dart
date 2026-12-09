import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';
import 'package:munaxa_work/src/ui/screens/missed_punches_screen.dart';
import 'package:munaxa_work/src/ui/widgets/waiting_bell.dart';

import 'fake_backend.dart';

/// A missed punch the morning after (owner, 9 Dec 2026): a card on Home, a folder under the bell
/// with its number, and the list, which says to ask HR (only HR adds a punch).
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

  Future<FakeIconBadge> pump(WidgetTester tester, FakeBackend backend) async {
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final badge = FakeIconBadge();
    final app = await backend.signedInApp(iconBadge: badge);
    await tester.pumpWidget(MunaxaWorkApp(app: app));
    await tester.runAsync(app.start);
    await settle(tester);
    return badge;
  }

  FakeBackend withMissed() => FakeBackend()
    ..missedPunches.add({'attendanceDate': '2026-12-08', 'kind': 'missing_clock_out'});

  testWidgets('Home says a punch was missed, and the bell and the app icon count it', (tester) async {
    final badge = await pump(tester, withMissed());
    expect(find.text('You missed a punch'), findsOneWidget);
    expect(find.textContaining('No clock-out on'), findsOneWidget);
    // One request waits for the manager, and one punch is missing.
    expect(badge.shown.last, 2);

    await tester.tap(find.byType(WaitingBell));
    await tester.pumpAndSettle();
    await tester.tap(find.descendant(of: find.byType(NotificationsSheet), matching: find.text('Missed punches')));
    await settle(tester);
    await tester.pumpAndSettle();
    expect(find.byType(MissedPunchesScreen), findsOneWidget);
    expect(find.text('Ask HR to add the missing punch for you.'), findsOneWidget);
  });

  testWidgets('no card when nothing was missed', (tester) async {
    await pump(tester, FakeBackend());
    expect(find.text('You missed a punch'), findsNothing);
  });
}
