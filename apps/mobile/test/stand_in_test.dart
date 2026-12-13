import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:munaxa_work/src/api/models.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';

import 'fake_backend.dart';

/// Stand-ins in the app (owner, 13 Dec 2026): the stand-in sees "You are approving for X until
/// ..." on Home, and an employee whose manager is covered sees who decides the waiting step.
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

  Future<void> open(WidgetTester tester, FakeBackend backend) async {
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final app = await backend.signedInApp();
    await tester.pumpWidget(MunaxaWorkApp(app: app));
    await tester.runAsync(app.start);
    await settle(tester);
  }

  test('reads the covers in my profile, and the last day covered', () {
    final profile = MyProfile.from({
      'managerStandIn': {
        'employmentId': 'e-5',
        'name': {'en': 'Lina Haddad'},
      },
      'standingInFor': [
        {
          'approver': {
            'employmentId': 'e-7',
            'name': {'en': 'Omar Nasser'},
          },
          'until': '2026-12-20T21:00:00Z',
        },
        {'approver': null, 'until': '2026-12-20T21:00:00Z'},
      ],
    });
    expect(profile.managerStandIn?.employmentId, 'e-5');
    expect(profile.standingInFor.single.approver.employmentId, 'e-7');
    expect(profile.standingInFor.single.lastDay.isBefore(profile.standingInFor.single.until), isTrue);
    expect(MyProfile.from({}).standingInFor, isEmpty);
  });

  testWidgets('a stand-in is told on Home whom they approve for', (tester) async {
    final backend = FakeBackend()..standingIn = true;
    await open(tester, backend);
    expect(find.textContaining('You are approving for Omar Nasser until'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('nobody covered: no note on Home', (tester) async {
    await open(tester, FakeBackend());
    expect(find.textContaining('You are approving for'), findsNothing);
  });

  testWidgets('a covered manager’s step names the stand-in while it waits', (tester) async {
    final backend = FakeBackend()..managerCovered = true;
    await open(tester, backend);
    await tester.tap(find.byType(NavigationDestination).at(1));
    await settle(tester);
    expect(find.textContaining('Waiting for Lina Haddad (standing in for Karim Jaber)'), findsOneWidget);
    await tester.tap(find.textContaining('Waiting for Lina Haddad'));
    await settle(tester);
    expect(find.text('1. Direct manager · Lina Haddad (standing in for Karim Jaber)'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
