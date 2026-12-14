// The pictures Google Play and the App Store show on the Munaxa Work page (ADR-0101).
//
// The real screens, with the real fonts and the made-up company of test/fake_backend.dart, in
// English and Arabic, at the sizes each store asks for. Written straight into the folders Fastlane
// uploads from, which git ignores: they are made again for every release, so they always show the
// app as it is. Skipped in normal runs; `bundle exec fastlane screenshots` runs it:
//   flutter test --tags store-screenshots --run-skipped test/store
//
// The App Store refuses pictures with an alpha channel, so each one is written as a plain RGB PNG
// by the small encoder at the bottom (no new package).
@Tags(['store-screenshots'])
library;

import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:munaxa_work/src/l10n/strings.dart';
import 'package:munaxa_work/src/theme/theme.dart';
import 'package:munaxa_work/src/ui/munaxa_work_app.dart';

import '../fake_backend.dart';

/// One store picture size: the screen in logical pixels and the pixel ratio that gives the
/// store's exact size in pixels.
class StoreSize {
  const StoreSize(this.name, this.logical, this.ratio, this.folder);

  final String name;
  final Size logical;
  final double ratio;

  /// Where the pictures go, given the store's language code.
  final String Function(String locale) folder;

  Size get pixels => logical * ratio;
}

/// Google Play: phone pictures, 1080 x 1920 (16:9, inside Play's 320-3840 px and 2:1 limits).
/// App Store: 6.9" iPhone 1320 x 2868, 6.3" iPhone 1206 x 2622, and 13" iPad 2064 x 2752, because
/// the app also runs on iPad (TARGETED_DEVICE_FAMILY 1,2). Fastlane tells the App Store sizes apart
/// by their pixels, so they share one folder per language.
final storeSizes = <StoreSize>[
  StoreSize('play-phone', const Size(360, 640), 3, (l) => 'fastlane/metadata/android/$l/images/phoneScreenshots'),
  StoreSize('iphone-6.9', const Size(440, 956), 3, (l) => 'fastlane/screenshots/$l'),
  StoreSize('iphone-6.3', const Size(402, 874), 3, (l) => 'fastlane/screenshots/$l'),
  StoreSize('ipad-13', const Size(1032, 1376), 2, (l) => 'fastlane/screenshots/$l'),
];

/// The app's language and each store's code for it.
const languages = <({String app, String play, String appStore})>[
  (app: 'en', play: 'en-US', appStore: 'en-US'),
  (app: 'ar', play: 'ar', appStore: 'ar-SA'),
];

/// The screens, in the order the stores show them: Home with the clock-in card, the leave
/// balances, the new request chooser, the payslip and the attendance week.
final screens = <({String name, String? tab, String? open})>[
  (name: 'home', tab: null, open: null),
  (name: 'leave', tab: 'tabLeave', open: null),
  (name: 'new-request', tab: 'tabLeave', open: 'newRequest'),
  (name: 'payslip', tab: 'tabPay', open: 'seeDetails'),
  (name: 'attendance', tab: null, open: 'myAttendance'),
];

String _word(S s, String key) => switch (key) {
  'tabLeave' => s.tabLeave,
  'tabPay' => s.tabPay,
  'newRequest' => s.newRequest,
  'seeDetails' => s.seeDetails,
  'myAttendance' => s.myAttendance,
  _ => throw ArgumentError(key),
};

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
  }

  Future<void> save(WidgetTester tester, Finder target, Size pixels, String path) async {
    final bytes = await tester.runAsync(() async {
      final image = await captureImage(target.evaluate().single);
      expect(Size(image.width.toDouble(), image.height.toDouble()), pixels, reason: path);
      final rgba = await image.toByteData(format: ui.ImageByteFormat.rawRgba);
      return encodeRgbPng(image.width, image.height, rgba!.buffer.asUint8List());
    });
    File(path)
      ..parent.createSync(recursive: true)
      ..writeAsBytesSync(bytes!);
  }

  for (final size in storeSizes) {
    for (final language in languages) {
      for (final (index, screen) in screens.indexed) {
        testWidgets('${size.name} ${language.app} ${screen.name}', (tester) async {
          tester.view.physicalSize = size.pixels;
          tester.view.devicePixelRatio = size.ratio;
          addTearDown(tester.view.reset);
          final s = S.of(language.app);
          final app = await FakeBackend().signedInApp(language: language.app);
          await tester.pumpWidget(MunaxaWorkApp(app: app));
          await tester.runAsync(app.start);
          await settle(tester);
          if (screen.tab != null) {
            await tester.tap(find.text(_word(s, screen.tab!)));
            await settle(tester);
            await tester.pump(const Duration(seconds: 1));
          }
          if (screen.open != null) {
            final link = find.text(_word(s, screen.open!));
            await tester.ensureVisible(link);
            await settle(tester);
            await tester.tap(link);
            await settle(tester);
            await tester.pump(const Duration(seconds: 1));
            await tester.pump(const Duration(seconds: 1));
          }
          final locale = size.name.startsWith('play') ? language.play : language.appStore;
          final file = '${size.folder(locale)}/${index + 1}_${size.name}_${screen.name}.png';
          await save(tester, find.byType(MunaxaWorkApp), size.pixels, file);
        });
      }
    }
  }

  // Google Play's feature graphic: 1024 x 500, the Munaxa Work logo on the brand band. The same
  // picture for both languages ("Munaxa" is never translated).
  testWidgets('play feature graphic', (tester) async {
    tester.view.physicalSize = const Size(1024, 500);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    const symbol = AssetImage('assets/brand/munaxa_symbol_white.png');
    const wordmark = AssetImage('assets/brand/munaxa_work_wordmark_white.png');
    // No RepaintBoundary of its own: the capture then comes from the screen's layer, in device
    // pixels, exactly as the app screens above.
    final graphic = ColoredBox(
      color: Palette.band,
      child: const Center(
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Image(image: symbol, height: 96),
            SizedBox(width: 24),
            Image(image: wordmark, height: 64),
          ],
        ),
      ),
    );
    await tester.pumpWidget(Directionality(textDirection: TextDirection.ltr, child: graphic));
    final context = tester.element(find.byType(ColoredBox));
    await tester.runAsync(() async {
      await precacheImage(symbol, context);
      await precacheImage(wordmark, context);
    });
    await tester.pump();
    for (final language in languages) {
      await save(
        tester,
        find.byType(ColoredBox),
        const Size(1024, 500),
        'fastlane/metadata/android/${language.play}/images/featureGraphic.png',
      );
    }
  });
}

/// A PNG of 8-bit RGB pixels (colour type 2, no alpha), each pixel laid over white first.
Uint8List encodeRgbPng(int width, int height, Uint8List rgba) {
  final raw = BytesBuilder(copy: false);
  final row = Uint8List(1 + width * 3); // filter byte 0 (none), then the row's pixels
  for (var y = 0; y < height; y++) {
    for (var x = 0; x < width; x++) {
      final i = (y * width + x) * 4;
      final a = rgba[i + 3];
      for (var c = 0; c < 3; c++) {
        row[1 + x * 3 + c] = (rgba[i + c] * a + 255 * (255 - a)) ~/ 255;
      }
    }
    raw.add(Uint8List.fromList(row));
  }
  final header = ByteData(13)
    ..setUint32(0, width)
    ..setUint32(4, height)
    ..setUint8(8, 8) // bit depth
    ..setUint8(9, 2); // colour type: RGB
  return (BytesBuilder(copy: false)
        ..add(const [137, 80, 78, 71, 13, 10, 26, 10])
        ..add(_chunk('IHDR', header.buffer.asUint8List()))
        ..add(_chunk('IDAT', Uint8List.fromList(ZLibCodec(level: 6).encode(raw.takeBytes()))))
        ..add(_chunk('IEND', Uint8List(0))))
      .takeBytes();
}

Uint8List _chunk(String type, Uint8List data) {
  final typeBytes = Uint8List.fromList(type.codeUnits);
  final out = ByteData(12 + data.length)..setUint32(0, data.length);
  final bytes = out.buffer.asUint8List()
    ..setRange(4, 8, typeBytes)
    ..setRange(8, 8 + data.length, data);
  out.setUint32(8 + data.length, _crc32(bytes.sublist(4, 8 + data.length)));
  return bytes;
}

final _crcTable = List<int>.generate(256, (n) {
  var c = n;
  for (var k = 0; k < 8; k++) {
    c = (c & 1) != 0 ? 0xEDB88320 ^ (c >> 1) : c >> 1;
  }
  return c;
});

int _crc32(Uint8List bytes) {
  var c = 0xFFFFFFFF;
  for (final b in bytes) {
    c = _crcTable[(c ^ b) & 0xFF] ^ (c >> 8);
  }
  return c ^ 0xFFFFFFFF;
}
