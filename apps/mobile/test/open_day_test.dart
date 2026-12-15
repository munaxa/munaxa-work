import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';

import 'fake_backend.dart';

/// My attendance shows a duration only for a start with its stop (owner, 15 Dec 2026). A day with
/// a clock-out and then a clock-in never closed has both times, but is a missed punch, not 0 min.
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

  String dateOf(DateTime d) => '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

  testWidgets('a day with a clock-in left open shows no duration and counts as missing', (tester) async {
    tester.view.physicalSize = const Size(390 * 3, 1400 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final now = DateTime.now();
    final yesterday = DateTime(now.year, now.month, now.day - 1);
    final out = DateTime(yesterday.year, yesterday.month, yesterday.day, 17, 0, 40).toUtc();
    final inAt = DateTime(yesterday.year, yesterday.month, yesterday.day, 17, 0, 52).toUtc();
    final backend = FakeBackend()
      ..earlierDays.add({
        'attendanceDate': dateOf(yesterday),
        'dayKind': 'working',
        'state': 'calculated',
        'expectedMinutes': 480,
        'firstInAt': inAt.toIso8601String(),
        'lastOutAt': out.toIso8601String(),
        'workedMinutes': 0,
        'leaveState': 'none',
      })
      ..missedPunches.add({'attendanceDate': dateOf(yesterday), 'kind': 'missing_clock_out'});
    final app = await backend.signedInApp();
    await tester.pumpWidget(MunaxaWorkApp(app: app));
    await tester.runAsync(app.start);
    await settle(tester);

    await tester.tap(find.byType(NavigationDestination).at(0));
    await settle(tester);
    await tester.ensureVisible(find.text(app.s.myAttendance));
    await settle(tester);
    await tester.tap(find.text(app.s.myAttendance));
    await settle(tester);

    expect(find.text('17:00 – …'), findsOneWidget);
    expect(find.textContaining('· 0 min'), findsNothing);
    expect(find.text(app.s.missingTimes), findsWidgets);
  });
}
