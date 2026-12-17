import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:munaxa_work/src/api/models.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';
import 'package:munaxa_work/src/ui/screens/ask_leave_sheet.dart';
import 'package:munaxa_work/src/ui/screens/balance_sheet.dart';

import 'package:munaxa_work/src/ui/widgets/list_picker.dart';

import 'fake_backend.dart';
import 'tab_helper.dart';

/// Owner test, 6 Dec 2026: sending leave said "Could not reach Munaxa Work" on a working phone (the
/// submission sent version 0 and the API answered 400); leave types in groups with Annual leave
/// chosen first; a photo as the document; the balance in full.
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
    final backend = FakeBackend()..usualLeaveTypes = true;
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

  /// "New request", then Leave or Hourly leave (owner, 13 Dec 2026).
  Future<void> openAsk(WidgetTester tester, String kind) async {
    await tester.tap(find.widgetWithText(FilledButton, 'New request'));
    await settle(tester);
    await tester.tap(find.descendant(of: find.byType(InkWell), matching: find.text(kind)).last);
    await settle(tester);
  }

  Future<void> askForTwoDays(WidgetTester tester) async {
    await openAsk(tester, 'Leave');
    await tester.tap(find.text('From'));
    await settle(tester);
    // The small calendar: first tap, last tap, the button at the bottom (owner, 13 Dec 2026).
    await tester.tap(find.text('10').first);
    await tester.pump();
    await tester.tap(find.text('11').first);
    await tester.pump();
    expect(find.text('2 days'), findsOneWidget);
    await tester.tap(find.text('Choose these dates'));
    await settle(tester);
    await tester.ensureVisible(find.textContaining('Send'));
    await tester.tap(find.textContaining('Send').last);
    await settle(tester);
  }

  test('Annual leave is chosen first, by its code, wherever the company listed it', () {
    const sick = LeaveType(
      id: 's',
      name: Bilingual(en: 'Sick leave'),
      unit: 'days',
      code: 'sick',
    );
    const hours = LeaveType(
      id: 'h',
      name: Bilingual(en: 'Personal hours'),
      unit: 'hours',
      code: 'p',
    );
    const annual = LeaveType(
      id: 'a',
      name: Bilingual(en: 'Holiday'),
      unit: 'days',
      code: 'annual',
    );
    expect(defaultLeaveType([hours, sick, annual])?.id, 'a');
    // No code: by its English name; no annual type at all: the first day type, not an hourly one.
    const named = LeaveType(
      id: 'n',
      name: Bilingual(en: 'Annual leave'),
      unit: 'days',
    );
    expect(defaultLeaveType([sick, named])?.id, 'n');
    expect(defaultLeaveType([hours, sick])?.id, 's');
    expect(defaultLeaveType(const []), isNull);
  });

  testWidgets('sending leave raises a draft and submits it as version 1, then says sent', (tester) async {
    final backend = await openLeave(tester);
    await askForTwoDays(tester);

    expect(backend.raisedLeave.single['leaveTypeId'], 't-annual');
    expect(backend.submittedLeave.single['expectedVersion'], 1);
    expect(find.textContaining('Could not reach'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('a failed submission takes the draft back and does not blame the connection', (tester) async {
    final backend = await openLeave(tester);
    backend.submissionFails = true;
    await askForTwoDays(tester);

    expect(backend.withdrawnDrafts, ['r-new']);
    expect(find.textContaining('Could not reach'), findsNothing);
    expect(find.text('Munaxa Work could not do this right now. Try again in a moment.'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('leave in days and in hours are asked apart, each from one dropdown, Annual leave first', (tester) async {
    await openLeave(tester);
    await openAsk(tester, 'Leave');

    final days = tester.widget<ListPickerField<String>>(find.byType(ListPickerField<String>));
    expect(days.selected, 't-annual');
    expect(find.text('Annual leave'), findsWidgets);
    // The list rises from the bottom with a back arrow (owner test, 14 Dec 2026).
    await tester.tap(find.byKey(const Key('leave-type-field')));
    await settle(tester);
    expect(find.text('Personal hours'), findsNothing);
    expect(find.byKey(const Key('list-picker-back')), findsOneWidget);
    await tester.tap(find.byKey(const Key('list-picker-back')));
    await settle(tester);
    expect(find.byKey(const Key('list-picker-back')), findsNothing);
    expect(tester.widget<ListPickerField<String>>(find.byType(ListPickerField<String>)).selected, 't-annual');
    await tester.tap(find.byKey(const Key('leave-type-field')));
    await settle(tester);
    await tester.tap(find.text('Sick leave').last);
    await settle(tester);
    expect(tester.widget<ListPickerField<String>>(find.byType(ListPickerField<String>)).selected, 't-sick');
    expect(find.text('Take a photo'), findsOneWidget);
    await tester.tap(find.byTooltip('Close'));
    await settle(tester);

    await openAsk(tester, 'Hourly leave');
    expect(find.text('Ask for hourly leave'), findsOneWidget);
    final hours = tester.widget<ListPickerField<String>>(find.byType(ListPickerField<String>));
    expect(hours.selected, isNot('t-annual'));
    expect(find.text('Personal hours'), findsWidgets);
    expect(find.text('Choose a file'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('tapping a balance shows it in full', (tester) async {
    await openLeave(tester);
    await tester.tap(find.byIcon(Icons.chevron_right).first);
    await settle(tester);

    expect(find.byType(BalanceDetails), findsOneWidget);
    expect(find.text('Brought over from last year'), findsOneWidget);
    expect(find.text('4 days'), findsOneWidget); // carried in: 1,920 minutes
    expect(find.text('Given this year'), findsOneWidget);
    // HR's +1 day counts in what was given (14 + 1), not as a line of its own (owner, 17 Dec 2026).
    expect(find.text('15 days'), findsWidgets);
    expect(find.text('Changed by HR'), findsNothing);
    expect(find.text('Taken'), findsWidgets);
    expect(find.text('5 days'), findsNWidgets(2)); // taken, and waiting: 2,400 minutes each
    // The fake's one request waits (r-1, Annual leave, 2,400 minutes).
    expect(find.textContaining('left once your waiting requests are approved'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
