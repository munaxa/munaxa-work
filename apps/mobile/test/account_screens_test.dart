import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:munaxa_work/src/auth/identity_client.dart';
import 'package:munaxa_work/src/auth/pkce.dart';
import 'package:munaxa_work/src/auth/token_store.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';

import 'fake_backend.dart';

/// Owner request, 1 Dec 2026 (Identity ADR-0014): two-step is the person's choice and is set in
/// the app; Microsoft or Google sign-in takes the email typed in the app; a forgotten password is
/// reset on the app's own screens.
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

  Future<void> pump(
    WidgetTester tester,
    FakeBackend backend, {
    MemoryTokenStore? store,
    BrowserSignInFake? browser,
  }) async {
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final app = store == null ? await backend.signedInApp() : backend.appWith(store, browser: browser?.call);
    await tester.pumpWidget(MunaxaWorkApp(app: app));
    await tester.runAsync(app.start);
    await settle(tester);
  }

  group('Microsoft or Google with the email typed in the app', () {
    final identity = IdentityClient(realConfig);

    test('the browser opens at the company page for that address', () {
      final url = identity.authorizeUrl(
        PkcePair.generate(),
        loginHint: ' rania@example.test ',
        language: 'ar',
      );
      expect(url.queryParameters['login_hint'], 'rania@example.test');
      expect(url.queryParameters['sign_in'], 'company');
      expect(url.queryParameters['lang'], 'ar');
      final plain = identity.authorizeUrl(PkcePair.generate());
      expect(plain.queryParameters.containsKey('login_hint'), isFalse);
      expect(plain.queryParameters.containsKey('sign_in'), isFalse);
    });

    test('a company without Microsoft or Google sign-in comes back with its reason', () {
      final pkce = PkcePair.generate();
      final back = Uri.https('work.test.munaxa.com', '/app/signed-in', {
        'error': 'access_denied',
        'error_description': 'company_sign_in_not_offered',
        'state': pkce.state,
        'iss': 'https://id.test.munaxa.com',
      });
      expect(identity.readReturn(back.toString(), pkce).error, 'company_sign_in_not_offered');
      final other = back.replace(
        queryParameters: {...back.queryParameters, 'error_description': '<b>anything</b>'},
      );
      expect(identity.readReturn(other.toString(), pkce).error, 'access_denied');
    });

    testWidgets('asks for the email first, then passes it to the browser', (tester) async {
      final browser = BrowserSignInFake();
      await pump(tester, FakeBackend(), store: MemoryTokenStore(), browser: browser);
      await tester.ensureVisible(find.text('Sign in with Microsoft or Google'));
      await tester.pump();
      await tester.tap(find.text('Sign in with Microsoft or Google'));
      await settle(tester);
      expect(find.textContaining('Type your work email first'), findsOneWidget);
      expect(browser.urls, isEmpty);

      await tester.enterText(find.byType(TextField).at(0), 'rania@example.test');
      await tester.ensureVisible(find.text('Sign in with Microsoft or Google'));
      await tester.pump();
      await tester.tap(find.text('Sign in with Microsoft or Google'));
      await settle(tester);
      expect(browser.urls.single.queryParameters['login_hint'], 'rania@example.test');
      expect(browser.urls.single.queryParameters['sign_in'], 'company');
      expect(find.textContaining('does not use Microsoft or Google sign-in'), findsOneWidget);
    });
  });

  testWidgets('forgot password: email, the emailed code, a new password, all in the app', (tester) async {
    final backend = FakeBackend();
    await pump(tester, backend, store: MemoryTokenStore());
    await tester.enterText(find.byType(TextField).at(0), 'rania@example.test');
    await tester.ensureVisible(find.text('Forgot your password?'));
    await tester.pump();
    await tester.tap(find.text('Forgot your password?'));
    await settle(tester);
    expect(find.text('Reset your password'), findsOneWidget);
    // The address typed on the sign-in screen comes along.
    expect(find.text('rania@example.test'), findsOneWidget);

    await tester.tap(find.text('Email me a code'));
    await settle(tester);
    expect(backend.resetBodies.single['identifier'], 'rania@example.test');
    expect(backend.resetBodies.single['lang'], 'en');

    await tester.enterText(find.byType(TextField), '00000000');
    await settle(tester);
    expect(find.text('That code is not right. Try again.'), findsOneWidget);

    await tester.enterText(find.byType(TextField), FakeBackend.resetCode);
    await settle(tester);
    expect(find.text('Choose a new password.'), findsOneWidget);

    await tester.enterText(find.byType(TextField).at(0), 'A-new-password-1');
    await tester.enterText(find.byType(TextField).at(1), 'A-different-one-2');
    await tester.tap(find.text('Save password'));
    await settle(tester);
    expect(find.text('The two passwords are not the same.'), findsOneWidget);

    await tester.enterText(find.byType(TextField).at(1), 'A-new-password-1');
    await tester.tap(find.text('Save password'));
    await settle(tester);
    expect(backend.newPassword, 'A-new-password-1');
    expect(backend.resetBodies.last['reset_token'], 'reset-token-1');
    expect(find.text('Your password is changed. Sign in with it now.'), findsOneWidget);

    await tester.tap(find.text('Back to sign in'));
    await settle(tester);
    expect(find.text('Work email'), findsOneWidget);
  });

  testWidgets('two-step: the person turns it on and off in the app', (tester) async {
    final backend = FakeBackend();
    await pump(tester, backend);
    await tester.tap(find.text('Me'));
    await settle(tester);
    await tester.ensureVisible(find.text('Two-step sign-in'));
    await tester.pump();
    await tester.tap(find.text('Two-step sign-in'));
    await settle(tester);
    expect(find.text('Off'), findsOneWidget);

    await tester.tap(find.text('Turn on two-step sign-in'));
    await settle(tester);
    expect(find.text('Type your password to continue.'), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'wrong');
    await tester.tap(find.text('Continue'));
    await settle(tester);
    expect(find.text('That password or code was not accepted.'), findsOneWidget);

    await tester.enterText(find.byType(TextField), FakeBackend.password);
    await tester.tap(find.text('Continue'));
    await settle(tester);
    expect(find.text('JBSW Y3DP EHPK 3PXP'), findsOneWidget);

    await tester.enterText(find.byType(TextField), FakeBackend.twoStepCode);
    await settle(tester);
    expect(backend.enrolled, isTrue);
    expect(find.text('aaaa-bbbb'), findsOneWidget);
    await tester.tap(find.text('Done'));
    await settle(tester);
    expect(find.text('On'), findsOneWidget);
    expect(find.text('You have 10 of 10 recovery codes left.'), findsOneWidget);

    // Turning off asks first, then for the password and a code.
    backend.confirmed = false;
    await tester.tap(find.text('Turn off two-step sign-in'));
    await settle(tester);
    await tester.tap(find.text('Turn off'));
    await settle(tester);
    expect(find.text('Type your password and a code from your authenticator app.'), findsOneWidget);
    await tester.enterText(find.byType(TextField).at(0), FakeBackend.password);
    await tester.enterText(find.byType(TextField).at(1), FakeBackend.twoStepCode);
    await tester.tap(find.text('Continue'));
    await settle(tester);
    expect(backend.enrolled, isFalse);
    expect(find.text('Off'), findsOneWidget);
    expect(
      backend.accountCalls,
      containsAllInOrder(['two-step', 'confirm', 'two-step/setup', 'two-step/confirm']),
    );
  });
}

/// Stands in for the system browser: records the address and comes back as Identity would for a
/// company that does not use Microsoft or Google sign-in.
class BrowserSignInFake {
  final List<Uri> urls = [];

  Future<String> call(Uri url, dynamic config) async {
    urls.add(url);
    return Uri.https('work.test.munaxa.com', '/app/signed-in', {
      'error': 'access_denied',
      'error_description': 'company_sign_in_not_offered',
      'state': url.queryParameters['state']!,
      'iss': 'https://id.test.munaxa.com',
    }).toString();
  }
}
