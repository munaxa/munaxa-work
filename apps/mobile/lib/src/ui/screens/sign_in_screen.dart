import 'package:flutter/material.dart';

import '../../auth/session.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';

/// The first screen: the Munaxa mark on the deep band, one button that opens the browser.
class SignInScreen extends StatelessWidget {
  const SignInScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;
    final busy = app.session.phase == SessionPhase.signingIn;
    final error = app.session.lastError;
    return Scaffold(
      backgroundColor: Palette.band,
      body: SafeArea(
        child: LayoutBuilder(
          builder: (context, constraints) => SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 24),
            child: ConstrainedBox(
              constraints: BoxConstraints(minHeight: constraints.maxHeight),
              child: IntrinsicHeight(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Align(
                      alignment: AlignmentDirectional.centerEnd,
                      child: TextButton(
                        onPressed: () => app.setLanguage(app.language == 'ar' ? 'en' : 'ar'),
                        style: TextButton.styleFrom(foregroundColor: Palette.onBand),
                        // The other language's name in its own font.
                        child: Text(
                          s.otherLanguage,
                          style: AppType(app.language == 'ar' ? 'en' : 'ar').strong(color: Palette.onBand),
                        ),
                      ),
                    ),
                    const Spacer(),
                    const _Wordmark(),
                    const SizedBox(height: 28),
                    Text(s.signInTagline, style: type.display(color: Palette.onBand)),
                    const SizedBox(height: 10),
                    Text(s.signInBody, style: type.body(color: Palette.onBandMuted)),
                    const Spacer(),
                    if (error != null) ...[
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: Palette.card,
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(s.signInError(error), style: type.small(color: Palette.danger)),
                      ),
                      const SizedBox(height: 14),
                    ],
                    FilledButton(
                      onPressed: busy ? null : () => app.session.signIn(),
                      style: FilledButton.styleFrom(
                        backgroundColor: Palette.card,
                        foregroundColor: Palette.band,
                        disabledBackgroundColor: Palette.card.withValues(alpha: 0.7),
                        disabledForegroundColor: Palette.band,
                        textStyle: type.button(color: Palette.band),
                      ),
                      child: Text(busy ? s.signingIn : s.signInButton),
                    ),
                    const SizedBox(height: 14),
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Icon(Icons.lock_outline, size: 16, color: Palette.onBandMuted),
                        const SizedBox(width: 6),
                        Expanded(
                          child: Text(s.signInHint, style: type.small(color: Palette.onBandMuted)),
                        ),
                      ],
                    ),
                    const SizedBox(height: 24),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// "munaxa work" in Latin letters in every language: the brand is never translated.
class _Wordmark extends StatelessWidget {
  const _Wordmark();

  @override
  Widget build(BuildContext context) {
    const latin = AppType('en');
    return Semantics(
      label: 'Munaxa Work',
      child: ExcludeSemantics(
        child: Directionality(
          textDirection: TextDirection.ltr,
          child: Row(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Container(
                width: 44,
                height: 44,
                alignment: Alignment.center,
                decoration: BoxDecoration(color: Palette.brand, borderRadius: BorderRadius.circular(12)),
                child: Text('m', style: latin.title(color: Palette.onBand)),
              ),
              const SizedBox(width: 12),
              Text('munaxa', style: latin.title(color: Palette.onBand)),
              const SizedBox(width: 6),
              Text(
                'work',
                style: latin.title(color: Palette.onBandMuted).copyWith(fontWeight: FontWeight.w400),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
