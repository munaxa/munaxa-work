import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';
import 'package:munaxa_work/src/ui/screens/announcements_screen.dart';

import 'fake_backend.dart';
import 'push_test.dart' show FakePush;

/// Announcements HR sends (owner, 8 Dec 2026): a card on Home under the clock-in card until it is
/// opened, the list with a red dot on unread ones, one in full, and the notification opens them.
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

  testWidgets('Home shows the newest unopened one; opening it marks it read and the card goes', (tester) async {
    final backend = withAnnouncements();
    await pump(tester, backend);

    expect(find.byType(AnnouncementHomeCard), findsOneWidget);
    expect(find.text('Office closed on Thursday'), findsOneWidget);
    expect(find.text('Survey results'), findsNothing);

    await tester.drag(find.byType(ListView).first, const Offset(0, -500));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Office closed on Thursday'));
    await settle(tester);
    await tester.pumpAndSettle();
    expect(find.byType(AnnouncementScreen), findsOneWidget);
    expect(backend.announcements.first['read'], isTrue);

    await tester.pageBack();
    await settle(tester);
    await tester.pumpAndSettle();
    expect(find.text('Office closed on Thursday'), findsNothing);
  });

  testWidgets('See all lists new ones with a red dot, then earlier ones', (tester) async {
    await pump(tester, withAnnouncements());

    final seeAll = find.descendant(of: find.byType(AnnouncementHomeCard), matching: find.text('See all'));
    await tester.drag(find.byType(ListView).first, const Offset(0, -500));
    await tester.pumpAndSettle();
    await tester.tap(seeAll);
    await settle(tester);
    await tester.pumpAndSettle();
    expect(find.byType(AnnouncementsScreen), findsOneWidget);
    expect(find.text('New'), findsOneWidget);
    expect(find.text('Earlier'), findsOneWidget);
    expect(find.byWidgetPredicate((widget) => widget is UnreadDot && widget.visible), findsOneWidget);
  });

  testWidgets('no card when there is nothing new', (tester) async {
    await pump(tester, FakeBackend());
    expect(find.text('Announcements'), findsNothing);
  });

  testWidgets('Arabic shows the Arabic title, or the English when HR wrote only that', (tester) async {
    await pump(tester, withAnnouncements(), language: 'ar');
    expect(find.text('إغلاق المكتب يوم الخميس'), findsOneWidget);
    expect(find.descendant(of: find.byType(AnnouncementHomeCard), matching: find.text('عرض الكل')), findsOneWidget);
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
