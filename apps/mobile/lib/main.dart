import 'package:flutter/material.dart';
import 'package:intl/date_symbol_data_local.dart';

import 'src/api/work_api.dart';
import 'src/app/app_state.dart';
import 'src/app/punch_sender.dart';
import 'src/app/push.dart';
import 'src/app/waiting.dart';
import 'src/auth/fresh_install.dart';
import 'src/auth/session.dart';
import 'src/auth/token_store.dart';
import 'src/config.dart';
import 'src/ui/munaxa_work_app.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await initializeDateFormatting('en');
  await initializeDateFormatting('ar');
  final config = AppConfig.fromEnvironment();
  final store = SecureTokenStore();
  final session = SessionController(config: config, store: store);
  await forgetEarlierInstall(
    store,
    endAtIdentity: (earlier) =>
        session.identity.revoke(refreshToken: earlier.refreshToken, organization: earlier.organization),
  );
  final api = WorkApi(config: config, session: session);
  final app = AppState(
    config: config,
    session: session,
    store: store,
    api: api,
    punches: PunchSender(store: store, api: api),
    // Off unless this build was given its Firebase settings (Work ADR-0089).
    push: pushServiceFor(FirebaseSettings.fromEnvironment),
    iconBadge: const PhoneIconBadge(),
  );
  runApp(MunaxaWorkApp(app: app));
  await app.start();
}
