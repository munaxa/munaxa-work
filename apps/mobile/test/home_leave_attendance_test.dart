import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';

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

  testWidgets('annual leave shows the year month by month up to the end of the year', (tester) async {
    await pump(
      tester,
      FakeBackend()
        ..usualLeaveTypes = true
        ..earnsMonthly = true,
      size: const Size(390, 1800),
    );
    await tap(tester, tabButton(1));
    await tap(tester, find.text('Annual leave').last);
    final card = find.byKey(const Key('month-by-month'));
    expect(card, findsOneWidget);
    expect(find.descendant(of: card, matching: find.text('By 31 Dec')), findsOneWidget);
    expect(find.descendant(of: card, matching: find.text('+1.75 days')), findsNWidgets(12));
    expect(find.descendant(of: card, matching: find.text('21 days')), findsOneWidget);
  });

  testWidgets('my attendance for this month asks for the month from its first day', (tester) async {
    final backend = FakeBackend();
    await pump(tester, backend);
    await tap(tester, find.text('My attendance'));
    expect(find.byKey(const Key('period-week')), findsOneWidget);
    await tap(tester, find.byKey(const Key('period-month')));
    final now = DateTime.now();
    final first = '${now.year}-${now.month.toString().padLeft(2, '0')}-01';
    expect(backend.urls.where((u) => u.path.endsWith('/me/attendance')).last.queryParameters['from'], first);
    await tap(tester, find.byKey(const Key('period-lastMonth')));
    final last = backend.urls.where((u) => u.path.endsWith('/me/attendance')).last.queryParameters;
    final start = DateTime(now.year, now.month - 1);
    expect(last['from'], '${start.year}-${start.month.toString().padLeft(2, '0')}-01');
  });
}
