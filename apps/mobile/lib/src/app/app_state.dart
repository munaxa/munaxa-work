import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:local_auth/local_auth.dart';

import '../api/models.dart';
import '../api/work_api.dart';
import '../auth/session.dart';
import '../auth/token_store.dart';
import '../config.dart';
import '../l10n/formats.dart';
import '../l10n/strings.dart';
import '../theme/theme.dart';
import 'location.dart';
import 'punch_queue.dart';

/// Unlocks the app with the phone's own fingerprint or face check. Replaceable in tests.
abstract class DeviceLock {
  Future<bool> available();
  Future<bool> unlock(String reason);
}

class LocalAuthLock implements DeviceLock {
  final LocalAuthentication _auth = LocalAuthentication();

  @override
  Future<bool> available() async {
    try {
      return await _auth.isDeviceSupported() && await _auth.canCheckBiometrics;
    } on Object {
      return false;
    }
  }

  @override
  Future<bool> unlock(String reason) async {
    try {
      // Fingerprint or face only, not the phone's PIN: the same rule as the School apps.
      return await _auth.authenticate(
        localizedReason: reason,
        biometricOnly: true,
        persistAcrossBackgrounding: true,
      );
    } on Object {
      return false;
    }
  }
}

/// Who is signed in and how the app is set up on this phone: language, app lock, who they are in
/// their company, and punches waiting to be sent.
class AppState extends ChangeNotifier {
  AppState({
    required this.config,
    required this.session,
    required this.store,
    required this.api,
    required this.punches,
    DeviceLock? lock,
    PhoneLocation? location,
    this.clockMap,
  }) : lock = lock ?? LocalAuthLock(),
       location = location ?? GeolocatorPhoneLocation();

  final AppConfig config;
  final SessionController session;
  final TokenStore store;
  final WorkApi api;
  final PunchQueue punches;
  final DeviceLock lock;

  /// The phone's location, read only at a punch (and for the clock card's map while Home is open).
  final PhoneLocation location;

  /// The clock card's map; null draws Munaxa's live map.
  final ClockMapBuilder? clockMap;

  static const _languageKey = 'language';
  static const _lockKey = 'app-lock';
  static const _signInWithKey = 'sign-in-with';
  static const _organizationKey = 'sign-in-organization';

  /// After this long in the background, an app with the lock on asks again.
  static const lockAfter = Duration(minutes: 5);

  String language = 'en';

  /// Whether this phone signs in with the organisation and an employee number rather than an email
  /// (Work ADR-0083, Identity ADR-0015), and the organisation last used: so the next sign-in, or a
  /// colleague's on a shared phone, only asks for the number and password. Not secret; kept after
  /// sign-out like the language.
  bool signInByNumber = false;
  String signInOrganization = '';
  bool lockEnabled = false;
  bool locked = false;
  DateTime? _backgroundSince;

  /// The last answer each screen loaded, so a tab opens at once and stays readable offline.
  /// In memory only, never on disk, and never payslips (AD-007); emptied on sign-out.
  final Map<String, Object?> screenCache = {};

  SessionProfile? profile;
  MyProfile? me;
  bool noCompany = false;
  bool profileFailed = false;

  S get s => S.of(language);
  Formats get formats => Formats(language);
  AppType get type => AppType(language);

  /// Letters and my profile follow the company's grants, so the app offers only what works.
  bool get canAskForLetters => profile?.can('letter.request-own') ?? false;
  bool get canSeeOwnProfile => profile?.can('people.read-own') ?? false;

  bool get canSeeTeam => (profile?.can('leave.approve-team') ?? false) && (me?.directReports ?? 0) > 0;

  String get firstName {
    final name = profile?.displayName.inLanguage(language) ?? me?.employment?.name.inLanguage(language);
    if (name == null || name.trim().isEmpty) return '';
    return name.trim().split(RegExp(r'\s+')).first;
  }

  Future<void> start() async {
    final saved = await store.preference(_languageKey);
    language = saved == 'ar' ? 'ar' : (saved == 'en' ? 'en' : _deviceLanguage());
    signInByNumber = await store.preference(_signInWithKey) == 'number';
    signInOrganization = await store.preference(_organizationKey) ?? '';
    lockEnabled = await store.preference(_lockKey) == 'on';
    locked = lockEnabled;
    await punches.load();
    session.addListener(_onSession);
    await session.restore();
  }

  String _deviceLanguage() => PlatformDispatcher.instance.locale.languageCode == 'ar' ? 'ar' : 'en';

  void _onSession() {
    if (session.phase == SessionPhase.signedIn && profile == null && !noCompany) {
      loadProfile();
    }
    if (session.phase == SessionPhase.signedOut) {
      // However the session ended (sign out, revoked, expired), nothing of this account may be
      // left for the next person who signs in on this phone: not its unsent punches, not its lock.
      profile = null;
      me = null;
      noCompany = false;
      screenCache.clear();
      if (punches.pending.isNotEmpty) punches.clear();
      if (lockEnabled) {
        lockEnabled = false;
        locked = false;
        store.setPreference(_lockKey, null);
      }
    }
    notifyListeners();
  }

  Future<void> loadProfile() async {
    profileFailed = false;
    final result = await api.get('/session/me', SessionProfile.from);
    switch (result) {
      case ApiOk(:final value):
        profile = value;
        noCompany = false;
        final preferred = value.preferredLanguage;
        if (await store.preference(_languageKey) == null && (preferred == 'ar' || preferred == 'en')) {
          language = preferred!;
        }
      case ApiNoCompany():
        noCompany = true;
      case ApiSignedOut():
        await signOut();
        return;
      default:
        profileFailed = true;
    }
    if (!noCompany) {
      final mine = await api.get('/me/leave/profile', MyProfile.from);
      if (mine is ApiOk<MyProfile>) me = mine.value;
    }
    notifyListeners();
    if (punches.pending.isNotEmpty) {
      await punches.flush();
      notifyListeners();
    }
  }

  /// Remembers how this phone signs in: with an email, or with [organization] and a number.
  Future<void> rememberSignIn({required bool byNumber, String? organization}) async {
    signInByNumber = byNumber;
    await store.setPreference(_signInWithKey, byNumber ? 'number' : null);
    if (organization != null && organization.trim().isNotEmpty) {
      signInOrganization = organization.trim();
      await store.setPreference(_organizationKey, signInOrganization);
    }
    notifyListeners();
  }

  Future<void> setLanguage(String next) async {
    language = next == 'ar' ? 'ar' : 'en';
    await store.setPreference(_languageKey, language);
    notifyListeners();
  }

  /// Turns the lock on only after the person has passed the check once, so they cannot lock
  /// themselves out with a lock their phone does not have.
  Future<bool> setLock(bool on) async {
    if (on) {
      if (!await lock.available()) return false;
      if (!await lock.unlock(s.unlockReason)) return false;
    }
    lockEnabled = on;
    await store.setPreference(_lockKey, on ? 'on' : null);
    notifyListeners();
    return true;
  }

  Future<void> unlock() async {
    if (await lock.unlock(s.unlockReason)) {
      locked = false;
      notifyListeners();
    }
  }

  void wentToBackground() => _backgroundSince = DateTime.now();

  void cameBack() {
    final since = _backgroundSince;
    _backgroundSince = null;
    if (lockEnabled && since != null && DateTime.now().difference(since) >= lockAfter) {
      locked = true;
      notifyListeners();
    }
    if (session.phase == SessionPhase.signedIn && punches.pending.isNotEmpty) {
      punches.flush().then((_) => notifyListeners());
    }
  }

  /// Everything this account left on the phone goes: the session, unsent punches, the lock.
  Future<void> signOut() async {
    screenCache.clear();
    await punches.clear();
    lockEnabled = false;
    locked = false;
    await store.setPreference(_lockKey, null);
    profile = null;
    me = null;
    noCompany = false;
    await session.signOut();
    notifyListeners();
  }
}

/// Keeps a screen out of screenshots and the app switcher while it is shown (Android FLAG_SECURE).
abstract final class SecureScreen {
  static const _channel = MethodChannel('munaxa/secure_screen');

  static Future<void> set(bool secure) async {
    try {
      await _channel.invokeMethod<void>('secure', secure);
    } on Object {
      // Not on Android, or in a test: nothing to do.
    }
  }
}
