import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';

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
    await tester.fling(find.byType(SingleChildScrollView).first, const Offset(0, 400), 1500);
    await settle(tester);
    await tester.pumpAndSettle();
    await settle(tester);
    expect(imageOnMe(), findsOneWidget);
  });

  testWidgets('the clock shows hours and minutes, no seconds (owner test, 16 Dec 2026)', (tester) async {
    await pump(tester, FakeBackend());
    final clock = RegExp(r'^\d\d:\d\d$');
    expect(find.byWidgetPredicate((w) => w is Text && clock.hasMatch(w.data ?? '')), findsWidgets);
    expect(find.byWidgetPredicate((w) => w is Text && RegExp(r'^\d\d:\d\d:\d\d$').hasMatch(w.data ?? '')), findsNothing);
  });

  testWidgets('scrolling down folds the big clock into the small clock bar', (tester) async {
    await pump(tester, FakeBackend());
    expect(find.byKey(const Key('punch-compact')), findsNothing);
    await tester.drag(find.byType(SingleChildScrollView).first, const Offset(0, -200));
    await tester.pump();
    // Half way the bar is not there yet; the big clock is fading.
    expect(find.byKey(const Key('punch-compact')), findsNothing);
    await tester.drag(find.byType(SingleChildScrollView).first, const Offset(0, -400));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('punch-compact')), findsOneWidget);
    await tester.drag(find.byType(SingleChildScrollView).first, const Offset(0, 900));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('punch-compact')), findsNothing);
  });
}
