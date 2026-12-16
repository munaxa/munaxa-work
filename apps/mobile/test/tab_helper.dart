import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:munaxa_work/src/ui/widgets/time_card.dart';

/// The glass tab bar's buttons, in order: Home, Leave, Pay, Team (owner, 16 Dec 2026: no Me tab).
Finder tabButton(int index) => find.byKey(Key('tab-${const ['home', 'leave', 'pay', 'team'][index]}'));

/// My picture at the top right of the tab on screen; it opens Me.
Finder get meButton => find.byKey(const Key('me-button')).first;

/// Scrolls [target] to the middle of the screen, clear of the small clock bar that Home keeps at
/// the top once the time card has scrolled away.
Future<void> showMiddle(WidgetTester tester, Finder target) async {
  await Scrollable.ensureVisible(tester.element(target), alignment: 0.5);
  await tester.pump();
}

/// Drags Home's white card (the time card above it stays still and takes no drags).
Future<void> dragHome(WidgetTester tester, Offset by) async {
  final panel = tester.getTopLeft(find.byType(HeroPanel).first);
  final start = Offset(panel.dx + 195, (panel.dy + 40).clamp(200.0, 700.0));
  await tester.dragFrom(start, by);
}
