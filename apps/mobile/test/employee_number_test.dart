import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:munaxa_work/src/auth/token_store.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';

import 'fake_backend.dart';

/// Owner request, 2 Dec 2026 (Work ADR-0083, Identity ADR-0015): "not all workplaces have emails".
/// Staff sign in with their organisation, employee number and password, and set that password with
/// a one-time setup code from their administrator.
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

  Future<void> pump(WidgetTester tester, FakeBackend backend, MemoryTokenStore store) async {
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final app = backend.appWith(store);
    await tester.pumpWidget(MunaxaWorkApp(app: app));
    await tester.runAsync(app.start);
    await settle(tester);
  }

  Future<void> tapText(WidgetTester tester, String text) async {
    await tester.ensureVisible(find.text(text));
    await tester.pump();
    await tester.tap(find.text(text));
    await settle(tester);
  }

  testWidgets('signs in with the organisation, the employee number and the password, and remembers how', (
    tester,
  ) async {
    final backend = FakeBackend();
    final store = MemoryTokenStore();
    await pump(tester, backend, store);
    await tapText(tester, 'Sign in with your employee number');
    // No Microsoft or Google button: that needs an email.
    expect(find.text('Sign in with Microsoft or Google'), findsNothing);
    expect(find.text('Employee number'), findsOneWidget);

    await tapText(tester, 'Sign in');
    expect(find.text('Enter your organisation, employee number and password.'), findsOneWidget);

    await tester.enterText(
      find.byKey(const ValueKey('sign-in-organization')),
      ' ${FakeBackend.organization} ',
    );
    await tester.enterText(find.byKey(const ValueKey('sign-in-number')), FakeBackend.employeeNumber);
    await tester.enterText(find.byType(TextField).at(2), 'wrong-password');
    await tapText(tester, 'Sign in');
    expect(backend.formBodies.last['organization'], FakeBackend.organization);
    expect(backend.formBodies.last['identifier'], FakeBackend.employeeNumber);
    expect(find.textContaining('That employee number and password do not match'), findsOneWidget);

    await tester.enterText(find.byType(TextField).at(2), FakeBackend.password);
    await tapText(tester, 'Sign in');
    expect(backend.formBodies.last['password'], FakeBackend.password);
    expect(store.session, isNotNull);
    // The next sign-in on this phone starts with the number and the organisation filled in.
    expect(store.preferences['sign-in-with'], 'number');
    expect(store.preferences['sign-in-organization'], FakeBackend.organization);
  });

  testWidgets('a remembered phone asks only for the number and password, and the organisation can change', (
    tester,
  ) async {
    final store = MemoryTokenStore()
      ..preferences['sign-in-with'] = 'number'
      ..preferences['sign-in-organization'] = FakeBackend.organization;
    await pump(tester, FakeBackend(), store);
    expect(find.text('Employee number'), findsOneWidget);
    expect(find.text(FakeBackend.organization), findsOneWidget);
    // Kept like a connection setting: no organisation field to type in, only "Change".
    expect(find.byKey(const ValueKey('sign-in-organization')), findsNothing);
    expect(find.byKey(const ValueKey('sign-in-organization-kept')), findsOneWidget);
    await tapText(tester, 'Change');
    expect(find.byKey(const ValueKey('sign-in-organization')), findsOneWidget);
    await tapText(tester, 'Sign in with your email');
    expect(find.text('Work email'), findsOneWidget);
  });

  testWidgets('first time: the setup code from the administrator, then the person’s own password', (
    tester,
  ) async {
    final backend = FakeBackend();
    final store = MemoryTokenStore();
    await pump(tester, backend, store);
    await tapText(tester, 'Sign in with your employee number');
    await tester.enterText(find.byKey(const ValueKey('sign-in-organization')), FakeBackend.organization);
    await tester.enterText(find.byKey(const ValueKey('sign-in-number')), FakeBackend.employeeNumber);
    await tapText(tester, 'First time, or have a setup code from your manager?');
    expect(find.text('Set your password'), findsOneWidget);
    // What was typed on the sign-in screen comes along.
    expect(find.text(FakeBackend.employeeNumber), findsOneWidget);

    await tester.enterText(find.byKey(const ValueKey('setup-code')), '11112222');
    await tapText(tester, 'Continue');
    expect(find.textContaining('That code is not right'), findsOneWidget);
    expect(backend.resetBodies.last['employee_number'], FakeBackend.employeeNumber);

    await tester.enterText(find.byKey(const ValueKey('setup-code')), FakeBackend.setupCode);
    await tapText(tester, 'Continue');
    expect(find.text('Choose a new password.'), findsOneWidget);

    await tester.enterText(find.byType(TextField).at(0), 'A-new-password-1');
    await tester.enterText(find.byType(TextField).at(1), 'A-new-password-1');
    await tapText(tester, 'Save password');
    expect(backend.newPassword, 'A-new-password-1');
    expect(backend.resetBodies.last['reset_token'], 'reset-token-1');
    expect(backend.resetBodies.last['organization'], 'org-1');
    expect(find.text('Your password is set. Sign in with it now.'), findsOneWidget);
    expect(store.preferences['sign-in-with'], 'number');
  });
}
