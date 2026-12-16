import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// Munaxa Work's colours on the phone: the owner's 30 November design (a deep burgundy band, the
/// Work burgundy for actions, a warm grey page and white cards), and its dark twin (owner, 8 Dec
/// 2026: "light/dark with option to user light/dark/follow system"). Every text colour passes
/// WCAG 2.2 AA on the surface it is used on, in both; `brandText` is the burgundy for words, lighter
/// in the dark so it stays readable on a dark card.
abstract final class Palette {
  /// Whether the dark colours are in use. Set by the app from the person's choice; every colour
  /// below follows it.
  static bool dark = false;

  static Color _pick(int light, int night) => Color(dark ? night : light);

  static Color get band => _pick(0xFF3B0D22, 0xFF2B0A19);
  static Color get brand => _pick(0xFF6E1E43, 0xFFB8457A);
  static Color get brandText => _pick(0xFF6E1E43, 0xFFE79BBE);
  static Color get page => _pick(0xFFF6F4F5, 0xFF141113);
  static Color get card => _pick(0xFFFFFFFF, 0xFF211C20);
  static Color get ink => _pick(0xFF1A1A1F, 0xFFF3EFF1);
  static Color get muted => _pick(0xFF5F5A63, 0xFFB9B0B6);
  static Color get hairline => _pick(0xFFF0ECEE, 0xFF2C2529);
  static Color get border => _pick(0xFFD9D2D6, 0xFF4A4046);
  static Color get onBand => const Color(0xFFFFFFFF);
  static Color get onBandMuted => const Color(0xFFE8CFDB);
  static Color get avatar => _pick(0xFFEAE4F0, 0xFF3A3040);
  static Color get brandTint => _pick(0xFFF7EEF2, 0xFF3B2130);

  static Color get okBg => _pick(0xFFE7F4EA, 0xFF16301F);
  static Color get okInk => _pick(0xFF1E6B34, 0xFF8FD6A4);
  static Color get waitBg => _pick(0xFFFDF0E1, 0xFF3A2810);
  static Color get waitInk => _pick(0xFF8A4B00, 0xFFF2B66B);
  static Color get infoBg => _pick(0xFFE8EEF8, 0xFF1A2638);
  static Color get infoInk => _pick(0xFF24477A, 0xFF9CBDF0);
  static Color get neutralBg => _pick(0xFFF1EEF0, 0xFF2A2428);
  static Color get neutralInk => _pick(0xFF4A4450, 0xFFD6CDD3);

  /// The red number on the Team tab and the bell (owner, 8 Dec 2026): white on red in both modes.
  static Color get count => _pick(0xFFC62828, 0xFFD32F2F);
  static Color get onCount => const Color(0xFFFFFFFF);
  static Color get danger => _pick(0xFFA1262B, 0xFFF07A7F);
  static Color get dangerBg => _pick(0xFFFBE9EA, 0xFF3A1719);

  /// The time card's burgundy top (owner, 16 Dec 2026): the same in both modes, deeper in the dark.
  static LinearGradient get heroGradient => LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomCenter,
    colors: dark
        ? const [Color(0xFF4A1430), Color(0xFF2E0B1B), Color(0xFF14070D)]
        : const [Color(0xFF7A2550), Color(0xFF5A1736), Color(0xFF3B0D22)],
    stops: const [0, 0.55, 1],
  );

  /// The rose light in the top right of the burgundy top.
  static Color get heroGlow => _pick(0x88C4628E, 0x668A3A60);

  /// The dimming behind a pop-up: the usual half black in the light, much deeper in the dark.
  static Color get scrim => _pick(0x8A000000, 0xD9000000);
}

/// The phone's own status bar (clock, battery): white icons in the dark, black in the light
/// (owner, 13 Dec 2026). Without it Android kept black icons everywhere.
SystemUiOverlayStyle statusBarStyle() => (Palette.dark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark)
    .copyWith(statusBarColor: Colors.transparent);

/// Type: Sora for headings and Inter for text in English; IBM Plex Sans Arabic for both in Arabic.
class AppType {
  const AppType(this.language);

  final String language;

  bool get _arabic => language == 'ar';

  TextStyle _style(String latin, double size, FontWeight weight, Color color, {double? height}) => TextStyle(
    fontFamily: _arabic ? 'IBMPlexSansArabic' : latin,
    fontSize: size,
    fontWeight: weight,
    // The Latin fonts are variable: the weight axis is set explicitly so every renderer agrees.
    fontVariations: _arabic ? null : [FontVariation('wght', weight.value.toDouble())],
    color: color,
    height: height,
  );

  TextStyle display({Color? color}) =>
      _style('Sora', 28, _arabic ? FontWeight.w700 : FontWeight.w600, color ?? Palette.ink, height: 1.2);
  TextStyle title({Color? color}) =>
      _style('Sora', 24, _arabic ? FontWeight.w700 : FontWeight.w600, color ?? Palette.ink, height: 1.25);
  TextStyle heading({Color? color}) =>
      _style('Sora', 17, _arabic ? FontWeight.w700 : FontWeight.w600, color ?? Palette.ink, height: 1.3);
  TextStyle figure({Color? color, double size = 20}) =>
      _style('Sora', size, FontWeight.w600, color ?? Palette.ink, height: 1.2);
  TextStyle body({Color? color, FontWeight weight = FontWeight.w400}) =>
      _style('Inter', 15, weight, color ?? Palette.ink, height: 1.4);
  TextStyle strong({Color? color}) => body(color: color, weight: FontWeight.w600);
  TextStyle small({Color? color, FontWeight weight = FontWeight.w400}) =>
      _style('Inter', 13, weight, color ?? Palette.muted, height: 1.4);
  TextStyle tiny({Color? color, FontWeight weight = FontWeight.w400}) =>
      _style('Inter', 12, weight, color ?? Palette.muted, height: 1.3);
  TextStyle button({Color? color}) => _style('Inter', 17, FontWeight.w600, color ?? Palette.onBand, height: 1.2);
}

ThemeData buildTheme(String language) {
  final type = AppType(language);
  final base = ThemeData(
    useMaterial3: true,
    colorScheme: ColorScheme.fromSeed(
      brightness: Palette.dark ? Brightness.dark : Brightness.light,
      seedColor: Palette.brand,
      primary: Palette.brand,
      onPrimary: Palette.onBand,
      surface: Palette.page,
      onSurface: Palette.ink,
      surfaceContainerHigh: Palette.card,
      surfaceContainerHighest: Palette.card,
      error: Palette.danger,
    ),
    scaffoldBackgroundColor: Palette.page,
    fontFamily: language == 'ar' ? 'IBMPlexSansArabic' : 'Inter',
  );
  return base.copyWith(
    textTheme: base.textTheme.apply(bodyColor: Palette.ink, displayColor: Palette.ink),
    // Words in burgundy (a "text" button) use the readable burgundy, lighter in the dark.
    textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(foregroundColor: Palette.brandText)),
    // Pop-ups dim the page behind them; in the dark the page is already near black, so the dimming
    // is deeper and the sheet gets an edge (owner test, 13 Dec 2026).
    dialogTheme: DialogThemeData(backgroundColor: Palette.card, barrierColor: Palette.scrim),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: Palette.page,
      modalBarrierColor: Palette.scrim,
      shape: RoundedRectangleBorder(
        borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
        side: Palette.dark ? BorderSide(color: Palette.border) : BorderSide.none,
      ),
    ),
    appBarTheme: AppBarTheme(systemOverlayStyle: statusBarStyle()),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: Palette.brand,
        foregroundColor: Palette.onBand,
        minimumSize: const Size.fromHeight(54),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        textStyle: type.button(),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: Palette.ink,
        minimumSize: const Size.fromHeight(48),
        side: BorderSide(color: Palette.border),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        textStyle: type.strong(),
      ),
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      // The page's ink as the background and the page colour for the words: dark on light in the
      // dark theme, light on dark in the light one (owner test, 9 Dec 2026: white on light grey).
      backgroundColor: Palette.ink,
      contentTextStyle: type.body(color: Palette.page),
      actionTextColor: Palette.page,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Palette.card,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: BorderSide(color: Palette.border),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: BorderSide(color: Palette.border),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: BorderSide(color: Palette.brand, width: 2),
      ),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: Palette.card,
      indicatorColor: Palette.brandTint,
      elevation: 0,
      height: 68,
      labelTextStyle: WidgetStateProperty.resolveWith(
        (states) => type.tiny(
          color: states.contains(WidgetState.selected) ? Palette.brandText : Palette.muted,
          weight: states.contains(WidgetState.selected) ? FontWeight.w600 : FontWeight.w400,
        ),
      ),
      iconTheme: WidgetStateProperty.resolveWith(
        (states) => IconThemeData(color: states.contains(WidgetState.selected) ? Palette.brandText : Palette.muted),
      ),
    ),
  );
}
