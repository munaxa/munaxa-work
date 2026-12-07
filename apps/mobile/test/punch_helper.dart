import 'package:flutter_test/flutter_test.dart';

/// Chooses what the punch is for on the home page, then punches (owner ask 7 Dec 2026: the choice
/// is on the main page, with no pop-up in between).
Future<void> punchFor(WidgetTester tester, String label) async {
  await tester.ensureVisible(find.text(label));
  await tester.pump();
  await tester.tap(find.text(label));
  await tester.pump();
  final button = find.text('Punch: $label');
  await tester.ensureVisible(button);
  await tester.pump();
  await tester.tap(button);
}
