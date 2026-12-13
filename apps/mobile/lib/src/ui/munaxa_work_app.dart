import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import '../app/app_state.dart';
import '../auth/session.dart';
import '../theme/theme.dart';
import 'screens/lock_screen.dart';
import 'screens/no_company_screen.dart';
import 'screens/shell.dart';
import 'screens/sign_in_screen.dart';
import 'widgets/common.dart';
import 'widgets/push_banner.dart';

class MunaxaWorkApp extends StatefulWidget {
  const MunaxaWorkApp({super.key, required this.app});

  final AppState app;

  @override
  State<MunaxaWorkApp> createState() => _MunaxaWorkAppState();
}

class _MunaxaWorkAppState extends State<MunaxaWorkApp> with WidgetsBindingObserver {
  /// While the app is not in front, its screens are covered, so the app switcher shows the brand
  /// and not a name, a balance or a team's leave.
  bool _covered = false;

  /// The colours last drawn: when they change, every screen is drawn again, open sheets included.
  bool _drawnDark = Palette.dark;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    widget.app.addListener(_onAppChanged);
  }

  /// "As the phone": the phone switched between light and dark.
  @override
  void didChangePlatformBrightness() {
    if (widget.app.applyAppearance()) _onAppChanged();
  }

  void _onAppChanged() {
    if (_drawnDark == Palette.dark) return;
    _drawnDark = Palette.dark;
    // Most screens draw again because they read the app's state; a few colours are read without
    // it, so every element is asked once, after this frame.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      void redraw(Element element) {
        element.markNeedsBuild();
        element.visitChildren(redraw);
      }

      (context as Element).visitChildren(redraw);
    });
    setState(() {});
  }

  @override
  void dispose() {
    widget.app.removeListener(_onAppChanged);
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final away = state != AppLifecycleState.resumed;
    if (away != _covered) setState(() => _covered = away);
    if (state == AppLifecycleState.paused || state == AppLifecycleState.hidden) {
      widget.app.wentToBackground();
    } else if (state == AppLifecycleState.resumed) {
      widget.app.cameBack();
    }
  }

  @override
  Widget build(BuildContext context) {
    return AppScope(
      app: widget.app,
      child: ListenableBuilder(
        listenable: widget.app,
        builder: (context, _) {
          final app = widget.app;
          return MaterialApp(
            title: 'Munaxa Work',
            debugShowCheckedModeBanner: false,
            theme: buildTheme(app.language),
            // The palette already follows the person's choice (light, dark or as the phone).
            themeMode: ThemeMode.light,
            // A language switch changes the fonts; a cross-fade between two scripts looks broken.
            themeAnimationDuration: Duration.zero,
            locale: Locale(app.language),
            supportedLocales: const [Locale('en'), Locale('ar')],
            localizationsDelegates: GlobalMaterialLocalizations.delegates,
            home: _home(app),
            builder: (context, child) => AnnotatedRegion<SystemUiOverlayStyle>(
              value: statusBarStyle(),
              child: Stack(
                children: [
                  ?_withConnectionBar(context, app, child),
                  if (app.session.phase == SessionPhase.signedIn && !app.locked)
                    Positioned(top: 0, left: 0, right: 0, child: PushBanner(app: app)),
                  if (_covered)
                    Positioned.fill(
                      child: ColoredBox(
                        color: Palette.band,
                        child: Center(child: Icon(Icons.lock_outline, color: Palette.onBand, size: 40)),
                      ),
                    ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  /// While the server cannot be reached, one "No connection" bar sits at the top of every screen,
  /// sheets and pages included, and the screens move down below it (owner, 13 Dec 2026).
  Widget? _withConnectionBar(BuildContext context, AppState app, Widget? child) {
    final show = app.session.phase == SessionPhase.signedIn && !app.locked && !app.serverReachable;
    if (!show || child == null) return child;
    return Column(
      children: [
        ConnectionBar(app: app),
        Expanded(
          child: MediaQuery.removePadding(context: context, removeTop: true, child: child),
        ),
      ],
    );
  }

  Widget _home(AppState app) {
    switch (app.session.phase) {
      case SessionPhase.starting:
        return Scaffold(backgroundColor: Palette.band);
      case SessionPhase.signedOut:
      case SessionPhase.signingIn:
        return const SignInScreen();
      case SessionPhase.signedIn:
        if (app.locked) return const LockScreen();
        if (app.noCompany || app.profileFailed) return const NoCompanyScreen();
        if (app.profile == null) {
          return Scaffold(
            body: Center(child: CircularProgressIndicator(color: Palette.brand)),
          );
        }
        return const Shell();
    }
  }
}
