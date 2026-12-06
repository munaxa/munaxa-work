import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:munaxa_work/src/app/location.dart';
import 'package:munaxa_work/src/app/punch_queue.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';
import 'package:munaxa_work/src/ui/widgets/clock_map.dart';

import 'fake_backend.dart';

/// Owner pick, 2 Dec 2026 (P1 items 1 to 6): balance and last pay cards, recent requests, the clock
/// card on Munaxa's map with location evidence, my profile, letters, and my password and devices.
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

  Future<FakeBackend> pump(WidgetTester tester, [FakeBackend? given, String? language]) async {
    final backend = given ?? FakeBackend();
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final app = await backend.signedInApp(language: language);
    await tester.pumpWidget(MunaxaWorkApp(app: app));
    await tester.runAsync(app.start);
    await settle(tester);
    return backend;
  }

  Future<void> openFromMe(WidgetTester tester, String row) async {
    await tester.tap(find.text('Me'));
    await settle(tester);
    await tester.scrollUntilVisible(find.text(row), 200, scrollable: find.byType(Scrollable).first);
    await tester.tap(find.text(row));
    await settle(tester);
  }

  group('Home', () {
    testWidgets('last pay stays hidden until asked; each balance has its card', (tester) async {
      await pump(tester);
      expect(find.text('Last pay'), findsOneWidget);
      expect(find.text('JOD ••••'), findsOneWidget);
      expect(find.textContaining('1,184.500'), findsNothing);
      await tester.tap(find.byTooltip('Show amount'));
      await tester.pump();
      expect(find.text('JOD 1,184.500'), findsOneWidget);
      expect(find.text('Annual leave'), findsWidgets);
      expect(find.text('14 days'), findsOneWidget);
    });

    testWidgets('recent requests list leave and letters together, with their state', (tester) async {
      await pump(tester);
      await tester.scrollUntilVisible(
        find.text('Recent requests'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('Salary certificate'), findsOneWidget);
      expect(find.text('Issued'), findsOneWidget);
      expect(find.text('Reference HR-2026-0412'), findsOneWidget);
      expect(find.text('Waiting'), findsOneWidget);
      await tester.ensureVisible(find.text('See all'));
      await tester.pump();
      await tester.tap(find.text('See all'));
      await settle(tester);
      expect(find.text('My requests'), findsOneWidget);
    });

    testWidgets('the clock card shows where the phone is and sends it with the punch', (tester) async {
      final backend = await pump(tester);
      expect(find.byType(SampleClockMap), findsOneWidget);
      expect(find.textContaining('Near Shmeisani'), findsOneWidget);
      expect(find.textContaining('within 12 m'), findsOneWidget);
      expect(find.text('Your location is saved with each clock-in and clock-out.'), findsOneWidget);

      await tester.tap(find.text('Clock out'));
      for (var i = 0; i < 4; i++) {
        await tester.pump(const Duration(milliseconds: 200));
      }
      await tester.tap(find.text('End work'));
      await settle(tester);
      final location = backend.punches.single['location']! as Map<String, Object?>;
      expect(location, {'latitude': 31.9665, 'longitude': 35.8936, 'accuracyMetres': 12});
    });

    testWidgets('a person who says no to location still clocks in, without it', (tester) async {
      final backend = FakeBackend();
      backend.location
        ..access = LocationAccess.denied
        ..answer = LocationAccess.deniedForever;
      await pump(tester, backend);
      expect(find.byType(SampleClockMap), findsNothing);
      expect(find.textContaining('asks for your location'), findsOneWidget);

      await tester.tap(find.text('Clock out'));
      for (var i = 0; i < 4; i++) {
        await tester.pump(const Duration(milliseconds: 200));
      }
      await tester.tap(find.text('End work'));
      await settle(tester);
      expect(backend.location.asked, 1);
      expect(backend.punches.single.containsKey('location'), isFalse);
      expect(backend.punches.single['kind'], 'clock_out');
      expect(find.textContaining('You can still clock in'), findsOneWidget);

      // Refused for good: the phone's prompt is not shown again on every punch.
      await tester.tap(find.text('Clock in'));
      for (var i = 0; i < 4; i++) {
        await tester.pump(const Duration(milliseconds: 200));
      }
      await tester.tap(find.text('Start work'));
      await settle(tester);
      expect(backend.location.asked, 1);
    });

    testWidgets('where the work site is checked, the card says so and a punch outside is refused', (
      tester,
    ) async {
      final backend = FakeBackend()
        ..locationRequired = true
        ..outsideArea = true;
      await pump(tester, backend);
      expect(find.textContaining('Your location is checked'), findsOneWidget);

      await tester.tap(find.text('Clock out'));
      for (var i = 0; i < 4; i++) {
        await tester.pump(const Duration(milliseconds: 200));
      }
      await tester.tap(find.text('End work'));
      await settle(tester);
      expect(backend.punches, isEmpty);
      expect(find.textContaining('outside your work area'), findsOneWidget);
    });

    testWidgets('where the work site is checked, no location means no punch is sent', (tester) async {
      final backend = FakeBackend()..locationRequired = true;
      backend.location
        ..access = LocationAccess.denied
        ..answer = LocationAccess.deniedForever;
      await pump(tester, backend);

      await tester.tap(find.text('Clock out'));
      for (var i = 0; i < 4; i++) {
        await tester.pump(const Duration(milliseconds: 200));
      }
      await tester.tap(find.text('End work'));
      await settle(tester);
      expect(backend.location.asked, 1);
      expect(backend.punches, isEmpty);
      expect(backend.calls.where((call) => call.contains('/me/attendance/events')), isEmpty);
      expect(find.textContaining('Your location is needed to clock in'), findsOneWidget);
      expect(find.textContaining('Turn it on to clock in at your work site'), findsOneWidget);
    });

    testWidgets('ask for a letter from Home', (tester) async {
      final backend = await pump(tester);
      await tester.ensureVisible(find.text('Ask for a letter'));
      await tester.pump();
      await tester.tap(find.text('Ask for a letter'));
      await settle(tester);
      expect(find.text('Experience letter'), findsOneWidget);
      expect(find.text('Needs approval first'), findsOneWidget);
      await tester.tap(find.text('Salary certificate').last);
      await tester.tap(find.text('العربية'));
      await tester.enterText(find.byType(TextField).first, '  Bank loan ');
      await tester.tap(find.text('Send request'));
      await settle(tester);
      expect(backend.letterRequests.single, {
        'letterTemplateId': '0190a3e1-0000-7000-8000-000000000001',
        'locale': 'ar',
        'purpose': 'Bank loan',
      });
      expect(find.text('Your request was sent to HR.'), findsOneWidget);
    });
  });

  group('Me', () {
    testWidgets('my profile: contact, address, emergency contact, education, certificates', (tester) async {
      await pump(tester);
      await openFromMe(tester, 'My profile');
      expect(find.text('Rania Saeed'), findsOneWidget);
      expect(find.text('+962 79 123 4567'), findsOneWidget);
      expect(find.text('Main'), findsOneWidget);
      expect(find.text('Mecca Street 12'), findsOneWidget);
      expect(find.textContaining('Amman, Jordan'), findsOneWidget);
      expect(find.textContaining('Sister'), findsOneWidget);
      await tester.scrollUntilVisible(find.text('PMP'), 200, scrollable: find.byType(Scrollable).last);
      expect(find.text('BSc Accounting'), findsOneWidget);
      expect(find.textContaining('Expires 1 Jan 2028'), findsOneWidget);
    });

    testWidgets('my profile in Arabic', (tester) async {
      await pump(tester, null, 'ar');
      await tester.tap(find.text('حسابي'));
      await settle(tester);
      await tester.scrollUntilVisible(
        find.text('ملفي الشخصي'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.tap(find.text('ملفي الشخصي'));
      await settle(tester);
      expect(find.text('رانيا سعيد'), findsOneWidget);
      expect(find.text('شارع مكة 12'), findsOneWidget);
      expect(find.textContaining('عمّان، الأردن'), findsOneWidget);
    });

    testWidgets('my letters show where each stands and the reference once issued', (tester) async {
      await pump(tester);
      await openFromMe(tester, 'My letters');
      expect(find.text('Salary certificate'), findsOneWidget);
      expect(find.text('Reference HR-2026-0412'), findsOneWidget);
      expect(find.text('Issued'), findsOneWidget);
    });

    testWidgets('devices: this phone first, and signing out the others', (tester) async {
      final backend = await pump(tester);
      await openFromMe(tester, 'Where I am signed in');
      expect(find.text('Android'), findsOneWidget);
      expect(find.text('This phone'), findsOneWidget);
      expect(find.text('Chrome on Windows'), findsOneWidget);
      await tester.tap(find.text('Sign out all other devices'));
      await tester.pump();
      await tester.tap(find.text('Sign out all other devices').last);
      await settle(tester);
      expect(backend.othersSignedOut, isTrue);
      expect(find.text('Chrome on Windows'), findsNothing);
      expect(find.text('You are signed in on this phone only.'), findsOneWidget);
    });

    testWidgets('change password: a wrong current one is refused, the right one signs out', (tester) async {
      final backend = await pump(tester);
      await openFromMe(tester, 'Change password');
      final fields = find.byType(TextField);
      await tester.enterText(fields.at(0), 'wrong-password');
      await tester.enterText(fields.at(1), 'A-much-longer-pass-2');
      await tester.enterText(fields.at(2), 'A-much-longer-pass-2');
      await tester.tap(find.widgetWithText(FilledButton, 'Change password'));
      await settle(tester);
      expect(find.text('Your current password is not right.'), findsOneWidget);
      expect(backend.changedPassword, isNull);

      await tester.enterText(fields.at(0), FakeBackend.password);
      await tester.enterText(fields.at(1), 'A-much-longer-pass-2');
      await tester.enterText(fields.at(2), 'A-much-longer-pass-2');
      await tester.tap(find.widgetWithText(FilledButton, 'Change password'));
      await settle(tester);
      expect(backend.changedPassword, 'A-much-longer-pass-2');
      expect(find.text('Work email'), findsOneWidget);
    });

    testWidgets('change password with two-step on asks for a code first', (tester) async {
      final backend = FakeBackend()..enrolled = true;
      await pump(tester, backend);
      await openFromMe(tester, 'Change password');
      final fields = find.byType(TextField);
      await tester.enterText(fields.at(0), FakeBackend.password);
      await tester.enterText(fields.at(1), 'A-much-longer-pass-2');
      await tester.enterText(fields.at(2), 'A-much-longer-pass-2');
      await tester.tap(find.widgetWithText(FilledButton, 'Change password'));
      await settle(tester);
      expect(find.textContaining('Two-step sign-in is on'), findsOneWidget);
      expect(backend.changedPassword, isNull);

      // The fields are kept for the second try; only the code is added.
      await tester.enterText(find.byType(TextField).at(3), FakeBackend.twoStepCode);
      await tester.tap(find.widgetWithText(FilledButton, 'Change password'));
      await settle(tester);
      expect(backend.changedPassword, 'A-much-longer-pass-2');
      expect(find.text('Work email'), findsOneWidget);
    });

    testWidgets('change password waits while a clock-in is not yet sent', (tester) async {
      final backend = await pump(tester);
      backend.online = false;
      await tester.tap(find.text('Clock out'));
      for (var i = 0; i < 4; i++) {
        await tester.pump(const Duration(milliseconds: 200));
      }
      await tester.tap(find.text('End work'));
      await settle(tester);
      // The "saved on this phone" note covers the bar for a few seconds.
      await tester.pump(const Duration(seconds: 6));
      await settle(tester);
      await openFromMe(tester, 'Change password');
      final fields = find.byType(TextField);
      await tester.enterText(fields.at(0), FakeBackend.password);
      await tester.enterText(fields.at(1), 'A-much-longer-pass-2');
      await tester.enterText(fields.at(2), 'A-much-longer-pass-2');
      await tester.tap(find.widgetWithText(FilledButton, 'Change password'));
      await settle(tester);
      expect(find.textContaining('still waiting to be sent'), findsOneWidget);
      expect(backend.changedPassword, isNull);

      backend.online = true;
      await tester.tap(find.widgetWithText(FilledButton, 'Change password'));
      await settle(tester);
      expect(backend.punches.single['kind'], 'clock_out');
      expect(backend.changedPassword, 'A-much-longer-pass-2');
    });

    testWidgets('a company without letters or profile grants shows neither', (tester) async {
      await pump(tester, FakeBackend()..grants = ['leave.read-own', 'attendance.read-own']);
      expect(find.text('Ask for a letter'), findsNothing);
      await tester.tap(find.text('Me'));
      await settle(tester);
      expect(find.text('My profile'), findsNothing);
      expect(find.text('My letters'), findsNothing);
      expect(find.text('Change password'), findsOneWidget);
    });
  });

  group('location evidence', () {
    test('an unsent punch keeps its location until it is sent, and drops an impossible one', () {
      const at = PunchLocation(latitude: 31.95, longitude: 35.91, accuracyMetres: 8);
      final punch = PendingPunch(
        kind: 'clock_in',
        clientKey: 'k',
        tappedAt: DateTime.utc(2026, 12, 2),
        location: at,
      );
      final again = PendingPunch.fromJson(punch.toJson());
      expect(again.location?.toJson(), at.toJson());
      final broken = PendingPunch.fromJson({
        ...punch.toJson(),
        'location': {'latitude': 91, 'longitude': 35.91},
      });
      expect(broken.location, isNull);
      final missing = PendingPunch.fromJson({
        ...punch.toJson(),
        'location': <String, Object?>{'accuracyMetres': 5},
      });
      expect(missing.location, isNull);
    });

    test('the place name is the nearest label the map drew, in the reader\'s language', () {
      const at = PunchLocation(latitude: 31.9665, longitude: 35.8936);
      final features = [
        {
          'properties': {'name': 'عمّان', 'name:en': 'Amman', 'name:ar': 'عمّان'},
          'geometry': {
            'type': 'Point',
            'coordinates': [35.9106, 31.9539],
          },
        },
        {
          'properties': {'name': 'الشميساني', 'name:en': 'Shmeisani'},
          'geometry': {
            'type': 'Point',
            'coordinates': [35.8950, 31.9680],
          },
        },
        'not a feature',
      ];
      expect(nearestPlaceName(features, at, 'en'), 'Shmeisani');
      expect(nearestPlaceName(features, at, 'ar'), 'الشميساني');
      expect(nearestPlaceName(const [], at, 'en'), isNull);
    });
  });
}
