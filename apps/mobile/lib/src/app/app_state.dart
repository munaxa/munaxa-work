import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart' show WidgetsBinding;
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
import 'punch_sender.dart';
import 'push.dart';
import 'waiting.dart';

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
      return await _auth.authenticate(localizedReason: reason, biometricOnly: true, persistAcrossBackgrounding: true);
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
    PushService? push,
    this.iconBadge = const NoIconBadge(),
  }) : lock = lock ?? LocalAuthLock(),
       location = location ?? GeolocatorPhoneLocation(),
       push = push ?? const NoPush() {
    api.onReach = _onReach;
    api.onLoaded = () => lastLoaded = DateTime.now();
  }

  final AppConfig config;
  final SessionController session;
  final TokenStore store;
  final WorkApi api;
  final PunchSender punches;
  final DeviceLock lock;

  /// The phone's location, read only at a punch (and for the clock card's map while Home is open).
  final PhoneLocation location;

  /// The clock card's map; null draws Munaxa's live map.
  final ClockMapBuilder? clockMap;

  /// Push notifications (Work ADR-0089); off in a build without Firebase settings.
  final PushService push;

  /// The mark on the app icon on the phone's home screen.
  final IconBadge iconBadge;

  /// Whether the Munaxa Work server answered the last call (owner, 13 Dec 2026). While it does
  /// not, the app stays open on what it last loaded, shows one "No connection" bar at the top, and
  /// offers nothing that sends (no punching offline: owner, 10 Dec 2026). The bar checks again every
  /// few seconds, and the app checks when it comes back to the front; once the server answers, the
  /// bar goes and every open screen loads again.
  bool serverReachable = true;

  /// When a screen last loaded from the server: the bar's "last updated" time.
  DateTime? lastLoaded;

  void _onReach(bool reached) {
    if (reached == serverReachable) return;
    if (!reached && session.phase != SessionPhase.signedIn) return;
    serverReachable = reached;
    if (reached) _refreshScreens();
    notifyListeners();
  }

  bool _checking = false;

  /// Asks the server once whether it is there; the answer moves [serverReachable].
  Future<void> checkConnection() async {
    if (_checking || session.phase != SessionPhase.signedIn) return;
    _checking = true;
    try {
      await api.get('/session/me', (_) => true);
    } finally {
      _checking = false;
    }
  }

  void _resetConnection() {
    serverReachable = true;
    lastLoaded = null;
  }

  /// Requests and claims waiting for this manager's answer (owner, 8 Dec 2026): the number on the
  /// Team tab, the bell on Home and the mark on the app icon all show this one list. Loaded with
  /// My team's data, so all three agree with the Team tab's list.
  List<WaitingItem> waiting = const [];

  void setWaiting(List<WaitingItem> next) {
    if (listEquals(next, waiting)) return;
    final countChanged = next.length != waiting.length;
    waiting = List.unmodifiable(next);
    if (countChanged) unawaited(iconBadge.show(bellCount));
    notifyListeners();
  }

  /// Announcements this person has not opened yet (owner, 9 Dec 2026: the bell is for everyone).
  int unreadAnnouncements = 0;

  /// Days with a punch missing that HR has not fixed yet (owner, 9 Dec 2026).
  int missedPunches = 0;

  /// What the bell counts, and the mark on the app icon: everything unread or waiting.
  int get bellCount => waiting.length + unreadAnnouncements + missedPunches;

  void setNotices({required int unreadAnnouncements, required int missedPunches}) {
    if (unreadAnnouncements == this.unreadAnnouncements && missedPunches == this.missedPunches) return;
    this.unreadAnnouncements = unreadAnnouncements;
    this.missedPunches = missedPunches;
    unawaited(iconBadge.show(bellCount));
    notifyListeners();
  }

  /// The token this phone registered for the person signed in, to forget at sign-out.
  String? _pushToken;
  StreamSubscription<String>? _tokenRefresh;

  /// The tab a tapped notification asks for, taken once by the tab bar.
  String? _openTab;

  /// A push that arrived while the app was open, shown once by the app as a banner.
  final ValueNotifier<ForegroundPush?> foregroundPush = ValueNotifier(null);

  /// Moves on when what the screens show may have changed elsewhere: a notification arrived or was
  /// tapped, or the app came back to the front. Every open list loads again (owner test, 7 Dec 2026:
  /// a manager had to pull to refresh to see the request a notification announced).
  final ValueNotifier<int> freshness = ValueNotifier(0);

  void _refreshScreens() => freshness.value++;

  static const _languageKey = 'language';
  static const _appearanceKey = 'appearance';
  static const _lockKey = 'app-lock';
  static const _signInWithKey = 'sign-in-with';
  static const _organizationKey = 'sign-in-organization';

  /// After this long in the background, an app with the lock on asks again.
  static const lockAfter = Duration(minutes: 5);

  /// After this long away, the open screens load again when the app comes back.
  static const _refreshAfter = Duration(seconds: 10);

  String language = 'en';

  /// Light, dark, or as the phone is set (owner, 8 Dec 2026): `light`, `dark` or `system`. Kept on
  /// the phone, after sign-out too, like the language.
  String appearance = 'system';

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
    appearance = _appearanceOf(await store.preference(_appearanceKey));
    applyAppearance();
    signInByNumber = await store.preference(_signInWithKey) == 'number';
    signInOrganization = await store.preference(_organizationKey) ?? '';
    lockEnabled = await store.preference(_lockKey) == 'on';
    locked = lockEnabled;
    // Owner, 10 Dec 2026: no punching offline. Punches an older version saved are never sent.
    await punches.discardSavedPunches();
    // Before anything can start Firebase: the notification that opened the app arrives once.
    push.opened.listen(_openFromPush);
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
      // left for the next person who signs in on this phone: not its lock,
      // not its notifications.
      _endPush();
      profile = null;
      me = null;
      noCompany = false;
      screenCache.clear();
      _resetConnection();
      if (lockEnabled) {
        lockEnabled = false;
        locked = false;
        store.setPreference(_lockKey, null);
      }
    }
    notifyListeners();
  }

  /// The photo HR put on this person's record (owner pick, 10 Dec 2026), or null: initials then.
  Uint8List? ownPhoto;

  /// Read again with the profile, so a photo HR changed shows after a pull to refresh.
  Future<void> loadOwnPhoto() async {
    if (!canSeeOwnProfile) return;
    final result = await api.bytes('/me/profile/photo');
    final next = result is ApiOk<Uint8List> && result.value.isNotEmpty ? result.value : null;
    if (next == null && ownPhoto == null) return;
    ownPhoto = next;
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
    if (profile != null) unawaited(_startPush());
    unawaited(loadOwnPhoto());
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

  static String _appearanceOf(String? value) => value == 'light' || value == 'dark' ? value! : 'system';

  /// Sets the colours from the choice and, for "as the phone", the phone's own setting. True when
  /// they changed.
  bool applyAppearance() {
    final night = appearance == 'dark' || (appearance == 'system' && _phoneBrightness() == Brightness.dark);
    if (night == Palette.dark) return false;
    Palette.dark = night;
    return true;
  }

  /// The phone's own light or dark: through the app's binding once it runs (tests set it there).
  static Brightness _phoneBrightness() {
    try {
      return WidgetsBinding.instance.platformDispatcher.platformBrightness;
    } on Object {
      return PlatformDispatcher.instance.platformBrightness;
    }
  }

  Future<void> setAppearance(String next) async {
    appearance = _appearanceOf(next);
    await store.setPreference(_appearanceKey, appearance);
    applyAppearance();
    notifyListeners();
  }

  Future<void> setLanguage(String next) async {
    language = next == 'ar' ? 'ar' : 'en';
    await store.setPreference(_languageKey, language);
    notifyListeners();
    // Notifications follow the app's language.
    final token = _pushToken;
    if (token != null) unawaited(_registerPush(token));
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
    if (session.phase == SessionPhase.signedIn && since != null && DateTime.now().difference(since) >= _refreshAfter) {
      _refreshScreens();
    } else if (!serverReachable) {
      unawaited(checkConnection());
    }
  }

  /// Registers this phone for the signed-in person's notifications, once permission is given.
  /// Needs the permission a person holds to choose their own language; without it, no push.
  Future<void> _startPush() async {
    if (!push.enabled || !(profile?.can('identity.preference.manage') ?? false)) return;
    final token = await push.start();
    if (token == null || session.phase != SessionPhase.signedIn) return;
    await _registerPush(token);
    await _tokenRefresh?.cancel();
    _tokenRefresh = push.tokenRefreshed.listen((next) => _registerPush(next));
    _foreground ??= push.received.listen((message) {
      foregroundPush.value = message;
      _refreshScreens();
    });
  }

  StreamSubscription<ForegroundPush>? _foreground;

  Future<void> _registerPush(String token) async {
    final result = await api.put('/me/push-device', {
      'token': token,
      'platform': defaultTargetPlatform == TargetPlatform.iOS ? 'ios' : 'android',
      'language': language,
    }, (_) => true);
    if (result is ApiOk) _pushToken = token;
  }

  /// Tells the server to stop (while the session still works), then ends the token itself.
  Future<void> _forgetPush() async {
    final token = _pushToken;
    if (token == null) return;
    await api.post('/me/push-device/forget', {'token': token}, (_) => true);
  }

  void _endPush() {
    _pushToken = null;
    _tokenRefresh?.cancel();
    _tokenRefresh = null;
    _foreground?.cancel();
    _foreground = null;
    foregroundPush.value = null;
    unawaited(push.stop());
  }

  void _openFromPush(String screen) {
    _openTab = switch (screen) {
      'approvals' => 'team',
      // An announcement opens Home with the announcements list on top (owner, 8 Dec 2026).
      'announcements' => 'announcements',
      // A missed punch opens Home with the missed punches on top (owner, 9 Dec 2026).
      'missed-punches' => 'missed-punches',
      'home' => 'home',
      _ => 'leave',
    };
    foregroundPush.value = null;
    _refreshScreens();
    notifyListeners();
  }

  /// The tab a tapped notification asked for, once; null when none.
  String? takeOpenTab() {
    final tab = _openTab;
    _openTab = null;
    return tab;
  }

  /// Opens what a push shown inside the app points to.
  void openForegroundPush() {
    final shown = foregroundPush.value;
    if (shown != null) _openFromPush(shown.screen);
  }

  /// Everything this account left on the phone goes: the session, unsent punches, the lock.
  Future<void> signOut() async {
    await _forgetPush();
    screenCache.clear();
    waiting = const [];
    unreadAnnouncements = 0;
    missedPunches = 0;
    unawaited(iconBadge.show(0));
    lockEnabled = false;
    locked = false;
    await store.setPreference(_lockKey, null);
    profile = null;
    me = null;
    ownPhoto = null;
    noCompany = false;
    await session.signOut();
    notifyListeners();
  }
}

/// Keeps a screen out of screenshots and the app switcher while it is shown (Android FLAG_SECURE;
/// on iPhone the app switcher and screen recording only, ADR-0099).
abstract final class SecureScreen {
  static const _channel = MethodChannel('munaxa/secure_screen');

  static Future<void> set(bool secure) async {
    try {
      await _channel.invokeMethod<void>('secure', secure);
    } on Object {
      // In a test: nothing to do.
    }
  }
}
