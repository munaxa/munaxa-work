/// Where this build of the app signs in and what it talks to.
///
/// One Work host serves everything the app needs: Munaxa Identity under `/api/auth/*` (the native
/// sign-in routes, Identity ADR-0004) and the Work API under `/api/v1/*`. A build for another
/// environment passes `--dart-define=MUNAXA_WORK_ORIGIN=https://<host>` and the matching
/// `-PmunaxaWorkHost=<host>` to Gradle, so the sign-in return link and the App Link agree.
class AppConfig {
  const AppConfig({
    required this.workOrigin,
    this.clientId = defaultClientId,
    this.identityIssuer = 'https://id.test.munaxa.com',
    this.environmentLabel = '',
  });

  factory AppConfig.fromEnvironment() => AppConfig(
    workOrigin: httpsOnly(
      const String.fromEnvironment('MUNAXA_WORK_ORIGIN', defaultValue: 'https://work.test.munaxa.com'),
    ),
    identityIssuer: const String.fromEnvironment(
      'MUNAXA_IDENTITY_ISSUER',
      defaultValue: 'https://id.test.munaxa.com',
    ),
    environmentLabel: const String.fromEnvironment('MUNAXA_ENVIRONMENT_LABEL', defaultValue: 'Testing'),
  );

  /// The Work host, refused unless it is https: the sign-in form sends the password there, so a
  /// build pointed at a plain-http address must fail at start, never send it in clear text.
  static Uri httpsOnly(String origin) {
    final uri = Uri.parse(origin);
    if (uri.scheme != 'https' || uri.host.isEmpty) {
      throw ArgumentError.value(origin, 'MUNAXA_WORK_ORIGIN', 'must be an https address');
    }
    return uri;
  }

  /// Identity's native client for this app (`IDENTITY_NATIVE_CLIENTS`). Public: a native app holds
  /// no secret, and the PKCE verifier is what binds a code to this install.
  static const String defaultClientId = 'work-mobile';

  final Uri workOrigin;
  final String clientId;

  /// Identity's issuer (`IDENTITY_BASE_URL`). The sign-in return carries it as `iss` (RFC 9207),
  /// and the app refuses a return from anywhere else.
  final String identityIssuer;

  /// Shown under the version on the "Me" screen, so a tester can see which environment this is.
  final String environmentLabel;

  /// The verified https App Link Identity sends the browser back to (Android App Links / iOS
  /// Universal Links). Registered exactly, so it must match Identity's configuration.
  Uri get redirectUri => workOrigin.replace(path: '/app/signed-in');

  Uri get authorizeUri => workOrigin.replace(path: '/api/auth/native/authorize');
  Uri get tokenUri => workOrigin.replace(path: '/api/auth/native/token');
  Uri get revokeUri => workOrigin.replace(path: '/api/auth/native/revoke');

  /// The app's own sign-in form (Identity ADR-0012): address and password, the organisation picked
  /// after it, the two-step code.
  Uri get passwordUri => workOrigin.replace(path: '/api/auth/native/password');
  Uri get organizationUri => workOrigin.replace(path: '/api/auth/native/organization');
  Uri get twoStepUri => workOrigin.replace(path: '/api/auth/native/two-step');

  /// Two-step settings and the forgotten password, on the app's own screens (Identity ADR-0014):
  /// `account/two-step`, `account/confirm`, `password-reset`, ... under `/api/auth/native/`.
  Uri nativeUri(String route) => workOrigin.replace(path: '/api/auth/native/$route');

  /// A Work API address. A path may carry its own query, such as `.../document?file=<id>` for one
  /// file of several (owner test, 9 Dec 2026: claim files did not open in the app, because the
  /// `?` was encoded into the path and the server answered "not found"). It stays a query.
  Uri api(String path, [Map<String, String>? query]) {
    final at = path.indexOf('?');
    final bare = at < 0 ? path : path.substring(0, at);
    final carried = at < 0 ? const <String, String>{} : Uri.splitQueryString(path.substring(at + 1));
    final all = <String, String>{...carried, ...?query};
    return workOrigin.replace(path: '/api/v1$bare', queryParameters: all.isEmpty ? null : all);
  }
}
