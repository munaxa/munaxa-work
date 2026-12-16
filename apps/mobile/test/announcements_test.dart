import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';
import 'package:munaxa_work/src/ui/screens/announcements_screen.dart';
import 'package:munaxa_work/src/ui/widgets/waiting_bell.dart';

import 'fake_backend.dart';
import 'push_test.dart' show FakePush;

/// Announcements HR sends (owner, 8 Dec 2026), kept once read (owner, 9 Dec 2026): Home's own card,
/// All announcements with a red dot on unread ones, the bell for everyone with only the unread
/// ones, both languages English above Arabic, and the notification opens them.
void main() {
  setUpAll(() async {
    await initializeDateFormatting('en');
    await initializeDateFormatting('ar');
  });

  Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 6; i++) {
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
      await tester.pump();
    }
  }

  FakeBackend withAnnouncements() => FakeBackend()
    ..announcements.addAll([
      {
        'announcementId': '0193b3a0-0000-7000-8000-000000000001',
        'title': {'en': 'Office closed on Thursday', 'ar': 'إغلاق المكتب يوم الخميس'},
        'body': {'en': 'The Shmeisani office is closed on Thursday 11 December for maintenance.'},
        'sentAt': '2026-12-08T15:26:00Z',
        'read': false,
      },
      {
        'announcementId': '0193b3a0-0000-7000-8000-000000000002',
        'title': {'en': 'Survey results'},
        'body': {'en': 'Thank you for answering this year’s survey.'},
        'sentAt': '2026-12-01T09:00:00Z',
        'read': true,
      },
    ]);

  Future<void> pump(WidgetTester tester, FakeBackend backend, {FakePush? push, String? language}) async {
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final app = await backend.signedInApp(language: language, push: push);
    await tester.pumpWidget(MunaxaWorkApp(app: app));
    await tester.runAsync(app.start);
    await settle(tester);
  }

  testWidgets('Home keeps its card: opening one marks it read and the card stays (9 Dec)', (tester) async {
    final backend = withAnnouncements();
    await pump(tester, backend);

    expect(find.byType(AnnouncementHomeCard), findsOneWidget);
    expect(find.text('Office closed on Thursday'), findsOneWidget);
    expect(find.text('Survey results'), findsNothing);

    await tester.drag(find.byType(SingleChildScrollView).first, const Offset(0, -500));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Office closed on Thursday'));
    await settle(tester);
    await tester.pumpAndSettle();
    expect(find.byType(AnnouncementScreen), findsOneWidget);
    expect(backend.announcements.first['read'], isTrue);

    await tester.pageBack();
    await settle(tester);
    await tester.pumpAndSettle();
    expect(find.byType(AnnouncementHomeCard), findsOneWidget);
    expect(find.text('Office closed on Thursday'), findsOneWidget);
  });

  testWidgets('All announcements lists new ones with a red dot, then earlier ones', (tester) async {
    await pump(tester, withAnnouncements());

    final all = find.descendant(of: find.byType(AnnouncementHomeCard), matching: find.text('All announcements'));
    await tester.drag(find.byType(SingleChildScrollView).first, const Offset(0, -500));
    await tester.pumpAndSettle();
    await tester.tap(all);
    await settle(tester);
    await tester.pumpAndSettle();
    expect(find.byType(AnnouncementsScreen), findsOneWidget);
    expect(find.text('New'), findsOneWidget);
    expect(find.text('Earlier'), findsOneWidget);
    expect(find.byWidgetPredicate((widget) => widget is UnreadDot && widget.visible), findsOneWidget);
    expect(find.text('Survey results'), findsOneWidget);
  });

  testWidgets('View more opens a card in place and marks it read', (tester) async {
    final backend = withAnnouncements();
    await pump(tester, backend);
    await tester.drag(find.byType(SingleChildScrollView).first, const Offset(0, -500));
    await tester.pumpAndSettle();
    await tester.tap(find.descendant(of: find.byType(AnnouncementHomeCard), matching: find.text('All announcements')));
    await settle(tester);
    await tester.pumpAndSettle();

    await tester.tap(find.text('View more').first);
    await settle(tester);
    await tester.pumpAndSettle();
    expect(find.text('Show less'), findsOneWidget);
    expect(backend.announcements.first['read'], isTrue);
  });

  testWidgets('no card before the company sends one', (tester) async {
    await pump(tester, FakeBackend());
    expect(find.byType(Megaphone), findsNothing);
  });

  testWidgets('English above Arabic, whatever the app language (owner, 9 Dec 2026)', (tester) async {
    await pump(tester, withAnnouncements(), language: 'ar');
    final english = tester.getTopLeft(find.text('Office closed on Thursday'));
    final arabic = tester.getTopLeft(find.text('إغلاق المكتب يوم الخميس'));
    expect(english.dy, lessThan(arabic.dy));
    expect(find.descendant(of: find.byType(AnnouncementHomeCard), matching: find.text('كل الإعلانات')), findsOneWidget);
  });

  testWidgets('the bell is there for everyone and opens the unread ones', (tester) async {
    await pump(tester, withAnnouncements());
    await tester.tap(find.byType(WaitingBell));
    await tester.pumpAndSettle();
    expect(find.byType(NotificationsSheet), findsOneWidget);
    await tester.tap(find.descendant(of: find.byType(NotificationsSheet), matching: find.text('Announcements')));
    await settle(tester);
    await tester.pumpAndSettle();
    expect(find.byType(AnnouncementsScreen), findsOneWidget);
    expect(find.text('Office closed on Thursday'), findsOneWidget);
    expect(find.text('Survey results'), findsNothing);
  });

  testWidgets('a tapped announcement notification opens the list over Home', (tester) async {
    final push = FakePush();
    await pump(tester, withAnnouncements(), push: push);

    push.tapped.add('announcements');
    await settle(tester);
    await tester.pumpAndSettle();
    expect(find.byType(AnnouncementsScreen), findsOneWidget);
  });
}
