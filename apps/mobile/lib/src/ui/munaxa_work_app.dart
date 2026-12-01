import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import '../app/app_state.dart';
import '../auth/session.dart';
import '../theme/theme.dart';
import 'screens/lock_screen.dart';
import 'screens/no_company_screen.dart';
import 'screens/shell.dart';
import 'screens/sign_in_screen.dart';
import 'widgets/common.dart';

class MunaxaWorkApp extends StatefulWidget {
  const MunaxaWorkApp({super.key, required this.app});

  final AppState app;

  @override
  State<MunaxaWorkApp> createState() => _MunaxaWorkAppState();
}

class _MunaxaWorkAppState extends State<MunaxaWorkApp> with WidgetsBindingObserver {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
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
            // A language switch changes the fonts; a cross-fade between two scripts looks broken.
            themeAnimationDuration: Duration.zero,
            locale: Locale(app.language),
            supportedLocales: const [Locale('en'), Locale('ar')],
            localizationsDelegates: GlobalMaterialLocalizations.delegates,
            home: _home(app),
          );
        },
      ),
    );
  }

  Widget _home(AppState app) {
    switch (app.session.phase) {
      case SessionPhase.starting:
        return const Scaffold(backgroundColor: Palette.band);
      case SessionPhase.signedOut:
      case SessionPhase.signingIn:
        return const SignInScreen();
      case SessionPhase.signedIn:
        if (app.locked) return const LockScreen();
        if (app.noCompany || app.profileFailed) return const NoCompanyScreen();
        if (app.profile == null) {
          return const Scaffold(body: Center(child: CircularProgressIndicator(color: Palette.brand)));
        }
        return const Shell();
    }
  }
}
