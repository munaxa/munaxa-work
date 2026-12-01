import 'package:flutter/material.dart';

/// The Munaxa Work logo for dark backgrounds: the Munaxa symbol beside the "munaxa. work"
/// wordmark, from the brand files in `@munaxa/platform` (`assets/work/logos/`).
///
/// Artwork, never text, so it reads the same in every language: "Munaxa" is never translated.
class MunaxaWorkLogo extends StatelessWidget {
  const MunaxaWorkLogo({super.key, this.height = 40});

  final double height;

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
              Image.asset('assets/brand/munaxa_symbol_white.png', height: height * 0.86),
              SizedBox(width: height * 0.36),
              Image.asset('assets/brand/munaxa_work_wordmark_white.png', height: height),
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
