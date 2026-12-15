import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:munaxa_work/src/l10n/strings.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';
import 'package:munaxa_work/src/ui/screens/me_screen.dart';

import 'fake_backend.dart';
import 'tab_helper.dart';

Future<void> settle(WidgetTester tester) async {
  for (var i = 0; i < 5; i++) {
    await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
    await tester.pump();
  }
}

void main() {
  test('the privacy policy link opens the address the store listings name', () {
    expect(privacyPolicyPage('en').toString(), 'https://www.munaxa.com/privacy/work-app');
    expect(privacyPolicyPage('ar').toString(), 'https://www.munaxa.com/privacy/work-app#arabic');
  });

  test('"Munaxa" stays in Latin letters in the Arabic wording', () {
    expect(S.ar.privacyPolicyUnavailable, contains('www.munaxa.com/privacy/work-app'));
  });

  testWidgets('Me shows "Privacy policy" beside "How to delete my account"', (tester) async {
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final app = await FakeBackend().signedInApp();
    await tester.pumpWidget(MunaxaWorkApp(app: app));
    await tester.runAsync(app.start);
    await settle(tester);
    await tester.tap(meButton);
    await settle(tester);
    await tester.scrollUntilVisible(find.text('Privacy policy'), 200, scrollable: find.byType(Scrollable).first);
    expect(find.text('Privacy policy'), findsOneWidget);
    expect(find.text('How to delete my account'), findsOneWidget);
  });
}
