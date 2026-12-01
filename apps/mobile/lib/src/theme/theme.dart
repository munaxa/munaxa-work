import 'package:flutter/material.dart';

/// Munaxa Work's colours on the phone: the owner's 30 November design (a deep burgundy band, the
/// Work burgundy for actions, a warm grey page and white cards). Every text colour here passes
/// WCAG 2.2 AA on the surface it is used on.
abstract final class Palette {
  static const band = Color(0xFF3B0D22);
  static const brand = Color(0xFF6E1E43);
  static const page = Color(0xFFF6F4F5);
  static const card = Color(0xFFFFFFFF);
  static const ink = Color(0xFF1A1A1F);
  static const muted = Color(0xFF5F5A63);
  static const hairline = Color(0xFFF0ECEE);
  static const border = Color(0xFFD9D2D6);
  static const onBand = Color(0xFFFFFFFF);
  static const onBandMuted = Color(0xFFE8CFDB);
  static const avatar = Color(0xFFEAE4F0);
  static const brandTint = Color(0xFFF7EEF2);

  static const okBg = Color(0xFFE7F4EA);
  static const okInk = Color(0xFF1E6B34);
  static const waitBg = Color(0xFFFDF0E1);
  static const waitInk = Color(0xFF8A4B00);
  static const infoBg = Color(0xFFE8EEF8);
  static const infoInk = Color(0xFF24477A);
  static const neutralBg = Color(0xFFF1EEF0);
  static const neutralInk = Color(0xFF4A4450);
  static const danger = Color(0xFFA1262B);
}

/// Type: Sora for headings and Inter for text in English; IBM Plex Sans Arabic for both in Arabic.
class AppType {
  const AppType(this.language);

  final String language;

  bool get _arabic => language == 'ar';

  TextStyle _style(String latin, double size, FontWeight weight, Color color, {double? height}) =>
      TextStyle(
        fontFamily: _arabic ? 'IBMPlexSansArabic' : latin,
        fontSize: size,
        fontWeight: weight,
        // The Latin fonts are variable: the weight axis is set explicitly so every renderer agrees.
        fontVariations: _arabic ? null : [FontVariation('wght', weight.value.toDouble())],
        color: color,
        height: height,
      );

  TextStyle display({Color color = Palette.ink}) =>
      _style('Sora', 28, _arabic ? FontWeight.w700 : FontWeight.w600, color, height: 1.2);
  TextStyle title({Color color = Palette.ink}) =>
      _style('Sora', 24, _arabic ? FontWeight.w700 : FontWeight.w600, color, height: 1.25);
  TextStyle heading({Color color = Palette.ink}) =>
      _style('Sora', 17, _arabic ? FontWeight.w700 : FontWeight.w600, color, height: 1.3);
  TextStyle figure({Color color = Palette.ink, double size = 20}) =>
      _style('Sora', size, FontWeight.w600, color, height: 1.2);
  TextStyle body({Color color = Palette.ink, FontWeight weight = FontWeight.w400}) =>
      _style('Inter', 15, weight, color, height: 1.4);
  TextStyle strong({Color color = Palette.ink}) => body(color: color, weight: FontWeight.w600);
  TextStyle small({Color color = Palette.muted, FontWeight weight = FontWeight.w400}) =>
      _style('Inter', 13, weight, color, height: 1.4);
  TextStyle tiny({Color color = Palette.muted, FontWeight weight = FontWeight.w400}) =>
      _style('Inter', 12, weight, color, height: 1.3);
  TextStyle button({Color color = Palette.onBand}) =>
      _style('Inter', 17, FontWeight.w600, color, height: 1.2);
}

ThemeData buildTheme(String language) {
  final type = AppType(language);
  final base = ThemeData(
    useMaterial3: true,
    colorScheme: ColorScheme.fromSeed(
      seedColor: Palette.brand,
      primary: Palette.brand,
      onPrimary: Palette.onBand,
      surface: Palette.page,
      onSurface: Palette.ink,
      error: Palette.danger,
    ),
    scaffoldBackgroundColor: Palette.page,
    fontFamily: language == 'ar' ? 'IBMPlexSansArabic' : 'Inter',
  );
  return base.copyWith(
    textTheme: base.textTheme.apply(bodyColor: Palette.ink, displayColor: Palette.ink),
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
        side: const BorderSide(color: Palette.border),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        textStyle: type.strong(),
      ),
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: Palette.ink,
      contentTextStyle: type.body(color: Palette.onBand),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Palette.card,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: Palette.border),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: Palette.border),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: Palette.brand, width: 2),
      ),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: Palette.card,
      indicatorColor: Palette.brandTint,
      elevation: 0,
      height: 68,
      labelTextStyle: WidgetStateProperty.resolveWith(
        (states) => type.tiny(
          color: states.contains(WidgetState.selected) ? Palette.brand : Palette.muted,
          weight: states.contains(WidgetState.selected) ? FontWeight.w600 : FontWeight.w400,
        ),
      ),
      iconTheme: WidgetStateProperty.resolveWith(
        (states) => IconThemeData(
          color: states.contains(WidgetState.selected) ? Palette.brand : Palette.muted,
        ),
      ),
    ),
  );
}
