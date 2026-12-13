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

  FakeBackend withMissed() =>
      FakeBackend()..missedPunches.add({'attendanceDate': '2026-12-08', 'kind': 'missing_clock_out'});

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
    expect(
      find.text('Tell HR the real time and why you missed it. Nothing changes until HR approves.'),
      findsOneWidget,
    );
    expect(find.text('5 of 5 requests left this month'), findsOneWidget);
  });

  testWidgets('asks HR to fix the missed punch with the real time and a reason (owner, 10 Dec 2026)', (tester) async {
    // Two days ago, so the day is always within the last seven days the request allows.
    final day = DateTime.now().subtract(const Duration(days: 2));
    final date = '${day.year}-${day.month.toString().padLeft(2, '0')}-${day.day.toString().padLeft(2, '0')}';
    final backend = FakeBackend()..missedPunches.add({'attendanceDate': date, 'kind': 'missing_clock_out'});
    await pump(tester, backend);
    await tester.tap(find.byType(WaitingBell));
    await tester.pumpAndSettle();
    await tester.tap(find.descendant(of: find.byType(NotificationsSheet), matching: find.text('Missed punches')));
    await settle(tester);
    await tester.pumpAndSettle();
    expect(find.byType(MissedPunchesScreen), findsOneWidget);

    await tester.tap(find.text('Ask HR to fix'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('fix-time')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Choose this time'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('fix-reason')), 'My phone had no internet at the gate.');
    await tester.pump();
    await tester.tap(find.byKey(const Key('fix-send')));
    await settle(tester);
    await tester.pumpAndSettle();

    final sent = backend.fixRequests.single;
    expect(sent['attendanceDate'], date);
    expect(sent['punchKind'], 'clock_out');
    expect(sent['reason'], 'My phone had no internet at the gate.');
    expect(DateTime.parse(sent['occurredAt']! as String).toLocal().hour, 17);
    expect(find.text('My requests to HR'), findsOneWidget);
    expect(find.text('Waiting for HR'), findsWidgets);
  });

  testWidgets('no card when nothing was missed', (tester) async {
    await pump(tester, FakeBackend());
    expect(find.text('You missed a punch'), findsNothing);
  });
}
