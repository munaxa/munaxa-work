// Pictures of the list picker (owner test, 14 Dec 2026), for review. Not run in CI:
//   flutter test --update-goldens --tags screenshots test/screens/list_picker_shots_test.dart
@Tags(['screenshots'])
library;

import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:munaxa_work/src/theme/theme.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';

import '../fake_backend.dart';
import '../tab_helper.dart';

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

  Future<void> shot(
    WidgetTester tester,
    String name, {
    String language = 'en',
    bool dark = false,
    int kind = 0,
    bool open = true,
  }) async {
    tester.view.physicalSize = const Size(390, 844) * 2;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    Map<String, Object?> type(String code, String en, String ar, {String unit = 'days'}) => {
      'leaveTypeId': 't-$code',
      'code': code,
      'name': {'en': en, 'ar': ar},
      'unit': unit,
    };
    final backend = FakeBackend()
      ..usualLeaveTypes = true
      ..moreLeaveTypes.addAll([
        type('hospital-sick', 'Hospital sick leave', 'إجازة مرضية (مستشفى)'),
        type('unpaid', 'Unpaid leave', 'إجازة بدون راتب'),
        type('paternity', 'Paternity leave', 'إجازة أبوة'),
        type('marriage', 'Marriage leave', 'إجازة زواج'),
        type('haj', 'Haj leave', 'إجازة حج'),
        type('bereavement-1', 'Death of a close relative', 'وفاة قريب من الدرجة الأولى'),
        type('official-mission', 'Formal mission', 'مهمة رسمية'),
        type('sick-hourly', 'Sick hours', 'مغادرة مرضية', unit: 'hours'),
        type('unpaid-hourly', 'Unpaid hours', 'مغادرة بدون راتب', unit: 'hours'),
        type('business-hourly', 'Business hours', 'مغادرة عمل', unit: 'hours'),
      ])
      ..moreClaimTypes.add({
        'claimTypeId': 'ct-home',
        'kind': 'remote_work',
        'name': {'en': 'Work from home', 'ar': 'العمل من المنزل'},
      });
    final app = await backend.signedInApp(language: language);
    if (dark) {
      await app.setAppearance('dark');
      addTearDown(() => Palette.dark = false);
    }
    await tester.pumpWidget(MunaxaWorkApp(app: app));
    await tester.runAsync(app.start);
    await settle(tester);
    await tester.tap(tabButton(1));
    await settle(tester);
    await tester.tap(find.byType(FilledButton).first);
    await settle(tester);
    // The second sheet's choices: Leave (0) or Hourly leave (1).
    final choices = find.descendant(of: find.byType(BottomSheet), matching: find.byType(InkWell));
    await tester.tap(choices.at(kind));
    await settle(tester);
    if (open) {
      await tester.tap(find.byKey(const Key('leave-type-field')));
      await settle(tester);
    }
    await expectLater(find.byType(MunaxaWorkApp), matchesGoldenFile('shots/$name.png'));
  }

  testWidgets('field', (t) => shot(t, 'picker-0-field', open: false));
  testWidgets('leave-en', (t) => shot(t, 'picker-1-leave-en'));
  testWidgets('hourly-en', (t) => shot(t, 'picker-2-hourly-en', kind: 1));
  testWidgets('leave-ar', (t) => shot(t, 'picker-3-leave-ar', language: 'ar'));
  testWidgets('leave-en-dark', (t) => shot(t, 'picker-4-leave-en-dark', dark: true));
  testWidgets('hourly-ar-dark', (t) => shot(t, 'picker-5-hourly-ar-dark', language: 'ar', dark: true, kind: 1));
}
