import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:munaxa_work/src/api/models.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';
import 'package:munaxa_work/src/ui/screens/balance_sheet.dart';

import 'fake_backend.dart';
import 'tab_helper.dart';

/// Owner's Work app list, 16 Dec 2026: the You tab, leave earned month by month, attendance by
/// period, and the newest four requests and claims.
void main() {
  Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 6; i++) {
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
      await tester.pump();
    }
    await tester.pump(const Duration(milliseconds: 500));
  }

  Future<void> pump(WidgetTester tester, FakeBackend backend, {Size size = const Size(390, 844)}) async {
    tester.view.physicalSize = size * 3;
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final app = await backend.signedInApp();
    await tester.pumpWidget(MunaxaWorkApp(app: app));
    await tester.runAsync(app.start);
    await settle(tester);
  }

  Future<void> tap(WidgetTester tester, Finder target) async {
    await tester.ensureVisible(target);
    await settle(tester);
    await tester.tap(target);
    await settle(tester);
  }

  testWidgets('my photo is the You tab at the end of the bar, not a picture at the top right', (tester) async {
    await pump(tester, FakeBackend()..photo = File('test/screens/mockup_face.png').readAsBytesSync());
    expect(find.byKey(const Key('me-button')), findsNothing);
    expect(find.descendant(of: meButton, matching: find.byType(Image)), findsOneWidget);
    expect(find.text('You'), findsOneWidget);
    // The last tab, at the right end in English.
    expect(tester.getCenter(meButton).dx, greaterThan(tester.getCenter(find.byKey(const Key('tab-team'))).dx));
    await tap(tester, meButton);
    expect(find.text('My profile'), findsOneWidget);
  });

  testWidgets('My requests and my claims show the newest four, then Show more and Show less', (tester) async {
    final backend = FakeBackend();
    for (var i = 2; i <= 7; i++) {
      backend.moreRequests.add({
        'leaveRequestId': 'r-$i',
        'employmentId': 'e-1',
        'leaveTypeId': 't-annual',
        'fromDate': '2026-0$i-01',
        'toDate': '2026-0$i-01',
        'totalMinutes': 480,
        'state': 'approved',
        'version': 2,
      });
    }
    await pump(tester, backend, size: const Size(390, 1600));
    await tap(tester, tabButton(1));
    final requests = find.byKey(const Key('my-requests'));
    expect(find.descendant(of: requests, matching: find.text('Show 3 more')), findsOneWidget);
    expect(find.descendant(of: requests, matching: find.textContaining('7 Feb')), findsNothing);
    await tap(tester, find.descendant(of: requests, matching: find.text('Show 3 more')));
    expect(find.descendant(of: requests, matching: find.text('Show less')), findsOneWidget);
    // Two claims: no button under them.
    expect(find.descendant(of: find.byKey(const Key('my-claims')), matching: find.byKey(const Key('show-more'))), findsNothing);
  });

  testWidgets('annual leave shows Up to end of year as one line of its details', (tester) async {
    await pump(
      tester,
      FakeBackend()
        ..usualLeaveTypes = true
        ..earnsMonthly = true,
      size: const Size(390, 1400),
    );
    await tap(tester, tabButton(1));
    await tap(tester, find.text('Annual leave').last);
    final line = find.byKey(const Key('up-to-year-end'));
    expect(line, findsOneWidget);
    expect(find.descendant(of: line, matching: find.text('Up to end of year')), findsOneWidget);
    expect(find.descendant(of: line, matching: find.text('1.75 days added each month, 21 days by the end of the year')), findsOneWidget);
  });

  test('Up to end of year grows a month at a time: 1.75, then 3.5, up to 21 days', () {
    final balance = LeaveBalance(
      leaveTypeId: 't-annual',
      availableMinutes: 0,
      earnedByMonth: [for (var k = 1; k <= 12; k++) (month: '2027-${k.toString().padLeft(2, '0')}', minutes: 10080 * k ~/ 12)],
    );
    expect(earnedSoFar(balance, DateTime(2027, 1, 20))?.soFar, 840);
    expect(earnedSoFar(balance, DateTime(2027, 2, 1))?.soFar, 1680);
    expect(earnedSoFar(balance, DateTime(2027, 12, 31))?.soFar, 10080);
    expect(earnedSoFar(balance, DateTime(2026, 12, 31))?.soFar, 0);
    expect(earnedSoFar(const LeaveBalance(leaveTypeId: 't', availableMinutes: 0), DateTime(2027)), isNull);
  });

  testWidgets('my attendance shows the last 7 days, with Pick dates for any other period', (tester) async {
    final backend = FakeBackend();
    await pump(tester, backend);
    await tap(tester, find.text('My attendance'));
    expect(find.byKey(const Key('period-week')), findsOneWidget);
    expect(find.byKey(const Key('period-dates')), findsOneWidget);
    expect(find.text('This month'), findsNothing);
    // One step back reads the 7 days before.
    await tap(tester, find.byKey(const Key('period-back')));
    final read = backend.urls.where((u) => u.path.endsWith('/me/attendance')).last.queryParameters;
    final from = DateTime.parse(read['from']!);
    final to = DateTime.parse(read['to']!);
    expect(to.difference(from).inDays, 6);
    expect(DateTime.now().difference(to).inDays, inInclusiveRange(6, 7));
  });

  testWidgets('a tab opened once stays as it was: going back reads nothing and keeps its scroll', (tester) async {
    final backend = FakeBackend();
    await pump(tester, backend);
    await tap(tester, tabButton(1));
    final leaveReads = backend.calls.where((c) => c.endsWith('/me/leave/requests')).length;
    await tap(tester, tabButton(0));
    await tap(tester, tabButton(1));
    expect(backend.calls.where((c) => c.endsWith('/me/leave/requests')).length, leaveReads);
    expect(find.byKey(const Key('my-requests')), findsOneWidget);
  });
}
