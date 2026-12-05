import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:munaxa_work/src/api/models.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';
import 'package:munaxa_work/src/ui/screens/leave_detail_sheet.dart';

import 'fake_backend.dart';

/// Owner test, 5 Dec 2026: tapping her own leave shows who approves it, in order, and where each
/// step stands, with a cancel button below while it waits.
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

  test('steps: decided ones carry their answer, the next one waits, later ones are not yet', () {
    final request = LeaveRequest.from({
      'leaveRequestId': 'r',
      'state': 'pending_approval',
      'approvalSteps': ['company_doctor', 'line_manager', 'hr'],
      'awaiting': 'line_manager',
      'stepDecisions': [
        {'step': 'company_doctor', 'decision': 'approved', 'decidedAt': '2026-12-04T09:00:00Z'},
      ],
    });
    final lines = stepLines(request);
    expect(lines.map((l) => l.step), ['company_doctor', 'line_manager', 'hr']);
    expect(lines[0].decision?.approved, isTrue);
    expect(lines[1].current, isTrue);
    expect(lines[2].current, isFalse);
    expect(lines[2].decision, isNull);
  });

  test('a rule without named steps shows the direct manager and the decision in force', () {
    final request = LeaveRequest.from({
      'leaveRequestId': 'r',
      'state': 'rejected',
      'ownDecision': {'decision': 'rejected', 'decidedAt': '2026-12-04T09:00:00Z', 'comment': 'Busy week'},
    });
    final lines = stepLines(request);
    expect(lines.single.step, 'line_manager');
    expect(lines.single.decision?.approved, isFalse);
    expect(request.comment, 'Busy week');
  });

  testWidgets('tapping a waiting request shows the approvers and can cancel it', (tester) async {
    final backend = await openLeave(tester);
    expect(find.textContaining('days · Waiting for HR'), findsOneWidget);
    await tester.tap(find.textContaining('days · Waiting for HR'));
    await settle(tester);

    expect(find.text('Approvals'), findsOneWidget);
    expect(find.text('1. Direct manager · Karim Jaber'), findsOneWidget);
    expect(find.text('Approved on 4 Dec'), findsOneWidget);
    expect(find.text('2. HR'), findsOneWidget);
    expect(find.text('Waiting for a decision'), findsOneWidget);

    await tester.ensureVisible(find.text('Cancel this request'));
    await tester.tap(find.text('Cancel this request'));
    await settle(tester);
    await tester.tap(find.text('Cancel this request').last);
    await settle(tester);
    expect(backend.withdrawnRequests, ['r-1']);
    expect(tester.takeException(), isNull);
  });
}
