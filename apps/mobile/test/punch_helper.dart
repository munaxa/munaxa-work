import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'tab_helper.dart';

/// Punches for [label] from Home: the likely punch is already on the big button; any other is
/// picked under ••• first (owner, 16 Dec 2026).
Future<void> punchFor(WidgetTester tester, String label) async {
  final button = find.text('Punch: $label');
  if (button.evaluate().isEmpty) {
    final more = find.byKey(const Key('punch-more'));
    await showMiddle(tester, more);
    await tester.pump();
    await tester.tap(more);
    await tester.pumpAndSettle();
    await tester.tap(find.text(label).last);
    await tester.pumpAndSettle();
  }
  await showMiddle(tester, button);
  await tester.pump();
  await tester.tap(button);
}
