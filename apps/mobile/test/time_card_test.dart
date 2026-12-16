import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';
import 'package:munaxa_work/src/ui/widgets/time_card.dart';

import 'fake_backend.dart';
import 'tab_helper.dart';

/// A 1 x 1 PNG, standing in for the photo HR put on the record.
final _photo = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
);

void main() {
  Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 6; i++) {
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
      await tester.pump();
    }
  }

  Future<FakeBackend> pump(WidgetTester tester, FakeBackend backend) async {
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final app = await backend.signedInApp();
    await tester.pumpWidget(MunaxaWorkApp(app: app));
    await tester.runAsync(app.start);
    await settle(tester);
    return backend;
  }

  Finder imageOnMe() => find.descendant(of: meButton, matching: find.byType(Image));

  testWidgets('my picture at the top right shows my photo (owner test, 16 Dec 2026)', (tester) async {
    await pump(tester, FakeBackend()..photo = _photo);
    expect(imageOnMe(), findsOneWidget);
  });

  testWidgets('a photo added after sign-in shows after pulling Home down', (tester) async {
    final backend = await pump(tester, FakeBackend());
    expect(imageOnMe(), findsNothing);
    backend.photo = _photo;
    await dragHome(tester, const Offset(0, 400));
    await tester.pump();
    await settle(tester);
    await tester.pumpAndSettle();
    await settle(tester);
    expect(imageOnMe(), findsOneWidget);
  });

  testWidgets('the clock shows hours and minutes, no seconds (owner test, 16 Dec 2026)', (tester) async {
    await pump(tester, FakeBackend());
    final clock = RegExp(r'^\d\d:\d\d$');
    expect(find.byWidgetPredicate((w) => w is Text && clock.hasMatch(w.data ?? '')), findsWidgets);
    expect(
      find.byWidgetPredicate((w) => w is Text && RegExp(r'^\d\d:\d\d:\d\d$').hasMatch(w.data ?? '')),
      findsNothing,
    );
  });

  testWidgets('scrolling: the clock section stays still and no small clock bar comes (owner test, 16 Dec 2026)', (
    tester,
  ) async {
    await pump(tester, FakeBackend());
    final clock = find.byWidgetPredicate((w) => w is Text && RegExp(r'^\d\d:\d\d$').hasMatch(w.data ?? ''));
    final before = tester.getTopLeft(clock.first);
    await dragHome(tester, const Offset(0, -500));
    await tester.pumpAndSettle();
    expect(tester.getTopLeft(clock.first), before);
    expect(clock, findsOneWidget);
    expect(find.textContaining('so far today'), findsNothing);
  });

  ScrollPosition homeScroll(WidgetTester tester) => tester
      .state<ScrollableState>(find.ancestor(of: find.byType(HeroPanel).first, matching: find.byType(Scrollable)).first)
      .position;

  testWidgets('a finger on the gliding white card stops it (owner test, 16 Dec 2026)', (tester) async {
    await pump(tester, FakeBackend());
    final panel = tester.getTopLeft(find.byType(HeroPanel).first);
    await tester.flingFrom(Offset(panel.dx + 195, panel.dy + 40), const Offset(0, -150), 3000);
    await tester.pump(const Duration(milliseconds: 16));
    await tester.pump(const Duration(milliseconds: 16));
    final position = homeScroll(tester);
    expect(position.isScrollingNotifier.value, isTrue);
    final card = tester.getTopLeft(find.byType(HeroPanel).first);
    final finger = await tester.startGesture(Offset(card.dx + 195, card.dy + 40));
    await tester.pump(const Duration(milliseconds: 16));
    final stoppedAt = position.pixels;
    await tester.pump(const Duration(milliseconds: 300));
    expect(position.pixels, stoppedAt);
    // And it turns back with the finger.
    await finger.moveBy(const Offset(0, 60));
    await tester.pump(const Duration(milliseconds: 16));
    await finger.moveBy(const Offset(0, 60));
    await tester.pump(const Duration(milliseconds: 16));
    expect(position.pixels, lessThan(stoppedAt));
    await finger.up();
    await tester.pumpAndSettle();
  });

  testWidgets('dragging on the clock section moves the white card too', (tester) async {
    await pump(tester, FakeBackend());
    final position = homeScroll(tester);
    await tester.dragFrom(const Offset(195, 200), const Offset(0, -200));
    await tester.pumpAndSettle();
    expect(position.pixels, greaterThan(100));
  });

  testWidgets('scrolling Home does not paint the time card again (owner, 16 Dec 2026: lag)', (tester) async {
    await pump(tester, FakeBackend());
    final layer = tester.renderObject<RenderRepaintBoundary>(find.byKey(const Key('time-card-layer')));
    final panel = tester.getTopLeft(find.byType(HeroPanel).first);
    final finger = await tester.startGesture(Offset(panel.dx + 195, panel.dy + 40));
    for (var i = 0; i < 10; i++) {
      await finger.moveBy(const Offset(0, -15));
      // The page moved and the dimming changed; the burgundy, clock and map wait for nothing.
      expect(layer.debugNeedsPaint, isFalse, reason: 'step $i');
      await tester.pump(const Duration(milliseconds: 16));
    }
    await finger.up();
    await tester.pumpAndSettle();
  });
}
