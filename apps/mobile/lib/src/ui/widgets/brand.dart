import 'package:flutter/material.dart';

import '../../theme/theme.dart';

/// The Munaxa Work logo: the Munaxa symbol beside the "munaxa. work" wordmark, from the brand files
/// in `@munaxa/platform` (`assets/work/logos/`). White for dark backgrounds; with [onLight], the
/// coloured artwork on a light background (and still white in the dark theme).
///
/// Artwork, never text, so it reads the same in every language: "Munaxa" is never translated.
class MunaxaWorkLogo extends StatelessWidget {
  const MunaxaWorkLogo({super.key, this.height = 40, this.onLight = false});

  final double height;
  final bool onLight;

  @override
  Widget build(BuildContext context) => Semantics(
    label: 'Munaxa Work',
    image: true,
    child: ExcludeSemantics(
      child: Directionality(
        textDirection: TextDirection.ltr,
        child: Align(
          alignment: AlignmentDirectional.centerStart,
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Image.asset(
                onLight && !Palette.dark ? 'assets/brand/munaxa_symbol.png' : 'assets/brand/munaxa_symbol_white.png',
                height: height * 0.86,
              ),
              SizedBox(width: height * 0.36),
              Image.asset(
                onLight && !Palette.dark
                    ? 'assets/brand/munaxa_work_wordmark.png'
                    : 'assets/brand/munaxa_work_wordmark_white.png',
                height: height,
              ),
            ],
          ),
        ),
      ),
    ),
  );
}

/// The Munaxa symbol alone, white, for dark backgrounds.
class MunaxaSymbol extends StatelessWidget {
  const MunaxaSymbol({super.key, this.height = 24});

  final double height;

  @override
  Widget build(BuildContext context) => Semantics(
    label: 'Munaxa Work',
    image: true,
    child: ExcludeSemantics(child: Image.asset('assets/brand/munaxa_symbol_white.png', height: height)),
  );
}

/// The large faint Munaxa mark on the sign-in header (Daylight split, owner, 14 Dec 2026). Always
/// on the right, in Arabic too (owner), so the caller places it with a physical `right`.
class MunaxaWatermark extends StatelessWidget {
  const MunaxaWatermark({super.key, this.height = 200});

  final double height;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: Image.asset(
      'assets/brand/munaxa_symbol_white.png',
      height: height,
      color: Palette.brand.withValues(alpha: Palette.dark ? 0.16 : 0.08),
      colorBlendMode: BlendMode.srcIn,
    ),
  );
}
