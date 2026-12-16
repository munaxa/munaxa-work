import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';

import 'fake_backend.dart';
import 'tab_helper.dart';

/// My attendance marks a day late and left early by the minutes the server found past HR's grace
/// (owner, 16 Dec 2026). The app never works it out from the shift times itself.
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

  Map<String, Object> day(DateTime date, {int late = 0, int early = 0, int inMinute = 0}) {
    final start = DateTime(date.year, date.month, date.day, 8).toUtc();
    final end = DateTime(date.year, date.month, date.day, 17).toUtc();
    return {
      'attendanceDate': dateOf(date),
      'dayKind': 'working',
      'state': 'calculated',
      'expectedMinutes': 540,
      'expectedStartAt': start.toIso8601String(),
      'expectedEndAt': end.toIso8601String(),
      'firstInAt': start.add(Duration(minutes: inMinute)).toIso8601String(),
      'lastOutAt': end.subtract(Duration(minutes: early)).toIso8601String(),
      'workedMinutes': 540 - inMinute - early,
      'leaveState': 'none',
      if (late > 0) 'lateMinutes': late,
      if (early > 0) 'earlyLeaveMinutes': early,
    };
  }

  testWidgets('a late and early day shows both marks; a day inside the grace shows Worked', (tester) async {
    tester.view.physicalSize = const Size(390 * 3, 1400 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final now = DateTime.now();
    final yesterday = DateTime(now.year, now.month, now.day - 1);
    final before = DateTime(now.year, now.month, now.day - 2);
    final backend = FakeBackend()
      // 25 minutes late and 20 minutes early, past the grace.
      ..earlierDays.add(day(yesterday, inMinute: 25, late: 25, early: 20))
      // 8 minutes after the start: inside a 10-minute grace, so the server sends no mark.
      ..earlierDays.add(day(before, inMinute: 8));
    final app = await backend.signedInApp();
    await tester.pumpWidget(MunaxaWorkApp(app: app));
    await tester.runAsync(app.start);
    await settle(tester);

    await tester.tap(tabButton(0));
    await settle(tester);
    await tester.ensureVisible(find.text(app.s.myAttendance));
    await settle(tester);
    await tester.tap(find.text(app.s.myAttendance));
    await settle(tester);

    expect(find.text('Late 25 min'), findsOneWidget);
    expect(find.text('Left early 20 min'), findsOneWidget);
    expect(find.text(app.s.dayOnTime), findsOneWidget);
    expect(find.text(app.s.leftEarly), findsOneWidget);
  });
}
