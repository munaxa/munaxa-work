// Pictures of the owner's 16 Dec 2026 asks (You tab, month-by-month leave, attendance period,
// first four requests), for review. Not run in CI:
//   flutter test --update-goldens --tags screenshots test/screens/mockups_test.dart
@Tags(['screenshots'])
library;

import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';
import 'package:munaxa_work/src/ui/screens/balance_sheet.dart';

import '../fake_backend.dart';

final _photo = File('test/screens/mockup_face.png').readAsBytesSync();

Future<void> _font(String family, List<String> files) async {
  final loader = FontLoader(family);
  for (final file in files) {
    loader.addFont(File(file).readAsBytes().then((b) => ByteData.view(b.buffer)));
  }
  await loader.load();
}

void main() {
  setUpAll(() async {
    await initializeDateFormatting('en');
    await initializeDateFormatting('ar');
    await _font('Sora', ['assets/fonts/sora_variable.ttf']);
    await _font('Inter', ['assets/fonts/inter_variable.ttf']);
    await _font('IBMPlexSansArabic', [
      'assets/fonts/ibm_plex_sans_arabic_regular.ttf',
      'assets/fonts/ibm_plex_sans_arabic_semi_bold.ttf',
      'assets/fonts/ibm_plex_sans_arabic_bold.ttf',
    ]);
    final flutterRoot = Platform.environment['FLUTTER_ROOT'] ?? '/opt/flutter-sdk/flutter';
    await _font('MaterialIcons', ['$flutterRoot/bin/cache/artifacts/material_fonts/MaterialIcons-Regular.otf']);
  });

  Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 6; i++) {
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 30)));
      await tester.pump();
    }
    await tester.pump(const Duration(seconds: 1));
  }

  FakeBackend backend() {
    final b = FakeBackend()
      ..photo = _photo
      ..usualLeaveTypes = true
      ..earnsMonthly = true;
    final now = DateTime.now();
    String day(DateTime d) => '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
    for (var i = 1; i <= 20; i++) {
      final d = now.subtract(Duration(days: i));
      if (d.weekday == DateTime.friday || d.weekday == DateTime.saturday) continue;
      final inAt = DateTime(d.year, d.month, d.day, 8, i % 3 == 0 ? 17 : 2).toUtc().toIso8601String();
      final outAt = DateTime(d.year, d.month, d.day, 16, 5).toUtc().toIso8601String();
      b.earlierDays.add({
        'attendanceDate': day(d),
        'dayKind': 'working',
        'state': 'calculated',
        'expectedMinutes': 480,
        'workedMinutes': i % 3 == 0 ? 468 : 483,
        'leaveState': 'none',
        'firstInAt': inAt,
        'lastOutAt': outAt,
        if (i % 3 == 0) 'lateMinutes': 12,
      });
    }
    for (var i = 2; i <= 7; i++) {
      b.moreRequests.add({
        'leaveRequestId': 'r-$i',
        'employmentId': 'e-1',
        'leaveTypeId': 't-annual',
        'fromDate': '2026-${(12 - i).toString().padLeft(2, '0')}-0$i',
        'toDate': '2026-${(12 - i).toString().padLeft(2, '0')}-0$i',
        'totalMinutes': 480,
        'state': 'approved',
        'version': 2,
        'requestedAt': '2026-${(12 - i).toString().padLeft(2, '0')}-01T08:00:00Z',
      });
    }
    for (var i = 3; i <= 7; i++) {
      b.moreClaims.add({
        'claimId': 'c-$i',
        'kind': 'overtime',
        'typeName': {'en': 'Overtime on a working day', 'ar': 'عمل إضافي في يوم عمل'},
        'workDate': '2026-${(12 - i).toString().padLeft(2, '0')}-1$i',
        'startTime': '17:00',
        'endTime': '19:00',
        'minutes': 120,
        'state': 'approved',
        'version': 2,
        'approvalSteps': ['line_manager', 'hr'],
        'decisions': <Object?>[],
      });
    }
    return b;
  }

  Future<void> shot(
    WidgetTester tester,
    String name, {
    String? language,
    Future<void> Function()? steps,
    Size size = const Size(390, 844),
  }) async {
    tester.view.physicalSize = size * 2;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    final app = await backend().signedInApp(language: language);
    await tester.pumpWidget(MunaxaWorkApp(app: app));
    await tester.runAsync(app.start);
    await settle(tester);
    if (steps != null) await steps();
    await settle(tester);
    await expectLater(find.byType(MunaxaWorkApp), matchesGoldenFile('mockups/$name.png'));
  }

  Future<void> tap(WidgetTester tester, Finder target) async {
    await tester.ensureVisible(target);
    await settle(tester);
    await tester.tap(target);
    await settle(tester);
  }

  for (final ar in [false, true]) {
    final lang = ar ? 'ar' : null;
    final sfx = ar ? '-ar' : '';
    testWidgets('home$sfx', (t) => shot(t, '2-home-you-tab$sfx', language: lang));
    testWidgets('you$sfx', (t) => shot(t, '2-you-tab-open$sfx', language: lang, steps: () => tap(t, find.byKey(const Key('tab-me')))));
    testWidgets('balance$sfx', (t) => shot(
      t,
      '3-annual-leave-up-to-end-of-year$sfx',
      language: lang,
      size: const Size(390, 1150),
      steps: () async {
        await tap(t, find.byKey(const Key('tab-leave')));
        await tap(t, find.text(ar ? 'إجازة سنوية' : 'Annual leave').last);
      },
    ));
    testWidgets('balance-february$sfx', (t) async {
      // As it would read on 10 February: two months reached, 3.5 days.
      balanceToday = () => DateTime(2026, 2, 10);
      addTearDown(() => balanceToday = DateTime.now);
      await shot(
        t,
        '3-annual-leave-up-to-end-of-year-in-february$sfx',
        language: lang,
        size: const Size(390, 1150),
        steps: () async {
          await tap(t, find.byKey(const Key('tab-leave')));
          await tap(t, find.text(ar ? 'إجازة سنوية' : 'Annual leave').last);
        },
      );
    });
    testWidgets('attendance$sfx', (t) => shot(
      t,
      '4-attendance-period$sfx',
      language: lang,
      size: const Size(390, 1100),
      steps: () async {
        await tap(t, find.text(ar ? 'حضوري' : 'My attendance'));
        
      },
    ));
    testWidgets('leave$sfx', (t) => shot(
      t,
      '5-leave-first-four$sfx',
      language: lang,
      size: const Size(390, 1500),
      steps: () => tap(t, find.byKey(const Key('tab-leave'))),
    ));
  }
}
