import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';

import 'package:munaxa_work/src/ui/widgets/time_card.dart';

import 'fake_backend.dart';
import 'tab_helper.dart';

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
    await tester.tap(tabButton(1));
    await settle(tester);
    return backend;
  }

  Future<void> reveal(WidgetTester tester, Finder target) async {
    await tester.scrollUntilVisible(target, 200, scrollable: find.byType(Scrollable).first);
    await settle(tester);
  }

  /// "New request" is on the burgundy top, which stays still while the white card scrolls over it
  /// (owner, 26 Dec 2026): scroll back up to reach it, as a person would.
  Future<void> backToTop(WidgetTester tester) async {
    tester.state<ScrollableState>(find.byType(Scrollable).first).position.jumpTo(0);
    await settle(tester);
  }

  testWidgets('lists my claims and opens the overtime and reimbursement forms', (tester) async {
    await openLeave(tester);
    await reveal(tester, find.textContaining('12.500 JOD'));
    expect(find.text('My overtime and reimbursements'), findsOneWidget);
    expect(find.textContaining('Vehicle fuel'), findsOneWidget);

    // One "New request", then the kind (owner, 13 Dec 2026).
    await backToTop(tester);
    await tester.tap(find.text('New request'));
    await settle(tester);
    await tester.tap(find.text('Overtime'));
    await settle(tester);
    expect(find.text('Claim overtime'), findsOneWidget);
    expect(find.text('Overtime on a working day'), findsOneWidget);
    expect(find.text('From time'), findsOneWidget);
    await tester.tap(find.byTooltip('Close'));
    await settle(tester);

    await backToTop(tester);
    await tester.tap(find.text('New request'));
    await settle(tester);
    await tester.tap(find.text('Reimbursement'));
    await settle(tester);
    expect(find.text('Ask for a reimbursement'), findsOneWidget);
    expect(find.text('Amount in JOD'), findsOneWidget);
    await tester.tap(find.text('Send'));
    await settle(tester);
    expect(find.text('Pick the day.'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('tapping a waiting claim shows its approvers, like leave, and can take it back', (tester) async {
    final backend = await openLeave(tester);
    await reveal(tester, find.textContaining('12.500 JOD'));
    expect(find.text('12.500 JOD · Waiting for HR'), findsOneWidget);
    await tester.tap(find.text('12.500 JOD · Waiting for HR'));
    await settle(tester);

    expect(find.text('Approvals'), findsOneWidget);
    expect(find.text('Client visit in Zarqa'), findsOneWidget);
    expect(find.text('Open the documents'), findsOneWidget);
    expect(find.text('1. Direct manager · Karim Jaber'), findsOneWidget);
    expect(find.text('Approved on 4 Dec'), findsOneWidget);
    expect(find.text('2. HR'), findsOneWidget);
    expect(find.text('Waiting for a decision'), findsOneWidget);
    expect(find.text('Fine'), findsOneWidget);

    await tester.ensureVisible(find.text('Take it back'));
    await tester.tap(find.text('Take it back'));
    await settle(tester);
    await tester.tap(find.text('Take it back').last);
    await settle(tester);
    expect(backend.withdrawnClaims, ['c-1']);
    expect(tester.takeException(), isNull);
  });

  testWidgets('a declined claim opens with the manager\'s note and no take-back', (tester) async {
    await openLeave(tester);
    await reveal(tester, find.textContaining('17:00 To 19:30'));
    await tester.tap(find.textContaining('17:00 To 19:30'));
    await settle(tester);

    expect(find.text('Project: Year-end stock count'), findsOneWidget);
    expect(find.text('Declined on 11 Nov'), findsOneWidget);
    expect(find.text('Not needed'), findsOneWidget);
    expect(find.text('Not agreed beforehand'), findsOneWidget);
    expect(find.text('Take it back'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('a manager answers a direct report\'s claim on My team, and can open it', (tester) async {
    final backend = FakeBackend()..teamClaim = true;
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final app = await backend.signedInApp();
    await tester.pumpWidget(MunaxaWorkApp(app: app));
    await tester.runAsync(app.start);
    await settle(tester);
    await tester.tap(find.text('Team'));
    await settle(tester);

    expect(find.text('Waiting for you (2)'), findsOneWidget);
    expect(find.textContaining('Vehicle fuel · '), findsOneWidget);
    expect(find.textContaining('20.000 JOD'), findsOneWidget);

    await tester.tap(find.textContaining('20.000 JOD'));
    await settle(tester);
    expect(find.text('Site visit'), findsOneWidget);
    expect(find.text('1. Direct manager'), findsOneWidget);
    expect(find.text('Take it back'), findsNothing);
    await tester.tapAt(const Offset(20, 20));
    await settle(tester);

    await tester.tap(find.text('Approve').last);
    await settle(tester);
    expect(backend.claimDecisions.single, {'decision': 'approved', 'expectedVersion': 1});
    expect(tester.takeException(), isNull);
  });

  testWidgets('the burgundy top with the title stays still while the white card scrolls over it', (tester) async {
    // Owner, 26 Dec 2026: "it scroll also the nav bar". Leave, Pay, Team and You keep their top
    // still, as Home does; the glass tab bar stays at the foot.
    await openLeave(tester);
    final title = find.text('Leave').first;
    final panel = find.byType(HeroPanel).first;
    final titleBefore = tester.getTopLeft(title);
    final panelBefore = tester.getTopLeft(panel);
    final barBefore = tester.getTopLeft(tabButton(1));
    await tester.drag(panel, const Offset(0, -300));
    await settle(tester);
    expect(tester.getTopLeft(title), titleBefore);
    expect(tester.getTopLeft(tabButton(1)), barBefore);
    expect(tester.getTopLeft(panel).dy, lessThan(panelBefore.dy - 100));
  });
}
