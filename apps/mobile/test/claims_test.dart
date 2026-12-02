import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';

import 'fake_backend.dart';

/// Overtime and reimbursement beside leave (owner ask, 2 Dec 2026; Work ADR-0087).
void main() {
  setUpAll(() async {
    await initializeDateFormatting('en');
    await initializeDateFormatting('ar');
  });

  Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 6; i++) {
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
      await tester.pump(const Duration(milliseconds: 250));
    }
  }

  Future<FakeBackend> openLeave(WidgetTester tester) async {
    final backend = FakeBackend();
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final app = await backend.signedInApp();
    await tester.pumpWidget(MunaxaWorkApp(app: app));
    await tester.runAsync(app.start);
    await settle(tester);
    await tester.tap(find.byType(NavigationDestination).at(1));
    await settle(tester);
    return backend;
  }

  Future<void> reveal(WidgetTester tester, Finder target) async {
    await tester.scrollUntilVisible(target, 200, scrollable: find.byType(Scrollable).first);
    await settle(tester);
  }

  testWidgets('lists my claims and opens the overtime and reimbursement forms', (tester) async {
    await openLeave(tester);
    await reveal(tester, find.text('12.500 JOD'));
    expect(find.text('My overtime and reimbursements'), findsOneWidget);
    expect(find.textContaining('Vehicle fuel'), findsOneWidget);

    await tester.ensureVisible(find.text('Overtime'));
    await tester.tap(find.text('Overtime'));
    await settle(tester);
    expect(find.text('Claim overtime'), findsOneWidget);
    expect(find.text('Overtime on a working day'), findsOneWidget);
    expect(find.text('From time'), findsOneWidget);
    await tester.tap(find.byTooltip('Close'));
    await settle(tester);

    await tester.ensureVisible(find.text('Reimbursement'));
    await tester.tap(find.text('Reimbursement'));
    await settle(tester);
    expect(find.text('Ask for a reimbursement'), findsOneWidget);
    expect(find.text('Amount in JOD'), findsOneWidget);
    await tester.tap(find.text('Send'));
    await settle(tester);
    expect(find.text('Pick the day.'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('a waiting claim can be taken back', (tester) async {
    final backend = await openLeave(tester);
    await reveal(tester, find.text('12.500 JOD'));
    await tester.tap(find.text('12.500 JOD'));
    await settle(tester);
    await tester.tap(find.text('Take it back'));
    await settle(tester);
    expect(backend.withdrawnClaims, ['c-1']);
  });
}
