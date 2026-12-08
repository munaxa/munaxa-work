import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';

/// A push notification the app received while it was open: shown inside the app.
typedef ForegroundPush = ({String title, String body, String screen});

/// Push notifications for this phone (Work ADR-0089). Replaceable in tests.
///
/// The server decides who is told what; the app only registers this phone's token after sign-in,
/// forgets it at sign-out, shows a push that arrives while the app is open, and opens the right
/// tab when one is tapped (`screen`: `approvals`, `requests` or `announcements`).
abstract class PushService {
  /// Whether this build can receive pushes at all (its Firebase settings were given).
  bool get enabled;

  /// Starts Firebase, asks the person's permission once (Android 13+, iPhone), and answers this
  /// phone's token, or null when push is off or refused.
  Future<String?> start();

  Stream<String> get tokenRefreshed;
  Stream<ForegroundPush> get received;

  /// The screen a tapped notification asks for, including the one that opened the app.
  Stream<String> get opened;

  /// Ends this phone's token, so nothing more reaches it for the person who signed out.
  Future<void> stop();
}

/// A build with no Firebase settings: push is off and the app works as before.
class NoPush implements PushService {
  const NoPush();

  @override
  bool get enabled => false;
  @override
  Future<String?> start() async => null;
  @override
  Stream<String> get tokenRefreshed => const Stream.empty();
  @override
  Stream<ForegroundPush> get received => const Stream.empty();
  @override
  Stream<String> get opened => const Stream.empty();
  @override
  Future<void> stop() async {}
}

/// The Firebase settings of this build, from `--dart-define` (never a committed file).
class FirebaseSettings {
  const FirebaseSettings({
    required this.apiKey,
    required this.appId,
    required this.senderId,
    required this.projectId,
  });

  static const FirebaseSettings fromEnvironment = FirebaseSettings(
    apiKey: String.fromEnvironment('FIREBASE_API_KEY'),
    appId: String.fromEnvironment('FIREBASE_APP_ID'),
    senderId: String.fromEnvironment('FIREBASE_MESSAGING_SENDER_ID'),
    projectId: String.fromEnvironment('FIREBASE_PROJECT_ID'),
  );

  final String apiKey;
  final String appId;
  final String senderId;
  final String projectId;

  bool get complete => apiKey.isNotEmpty && appId.isNotEmpty && senderId.isNotEmpty && projectId.isNotEmpty;
}

PushService pushServiceFor(FirebaseSettings settings) =>
    settings.complete ? FirebasePush(settings) : const NoPush();

class FirebasePush implements PushService {
  FirebasePush(this.settings);

  final FirebaseSettings settings;
  final StreamController<String> _opened = StreamController<String>.broadcast();
  bool _started = false;

  @override
  bool get enabled => true;

  FirebaseMessaging get _messaging => FirebaseMessaging.instance;

  @override
  Future<String?> start() async {
    try {
      if (!_started) {
        if (Firebase.apps.isEmpty) {
          await Firebase.initializeApp(
            options: FirebaseOptions(
              apiKey: settings.apiKey,
              appId: settings.appId,
              messagingSenderId: settings.senderId,
              projectId: settings.projectId,
            ),
          );
        }
        FirebaseMessaging.onMessageOpenedApp.listen((message) => _open(message.data));
        final initial = await _messaging.getInitialMessage();
        if (initial != null) _open(initial.data);
        _started = true;
      }
      final permission = await _messaging.requestPermission();
      if (permission.authorizationStatus == AuthorizationStatus.denied) return null;
      return await _messaging.getToken();
    } on Object catch (error) {
      debugPrint('push unavailable: ${error.runtimeType}');
      return null;
    }
  }

  void _open(Map<String, dynamic> data) {
    final screen = data['screen'];
    if (screen is String) _opened.add(screen);
  }

  @override
  Stream<String> get tokenRefreshed => _started ? _messaging.onTokenRefresh : const Stream.empty();

  @override
  Stream<ForegroundPush> get received => _started
      ? FirebaseMessaging.onMessage.map(
          (message) => (
            title: message.notification?.title ?? '',
            body: message.notification?.body ?? '',
            screen: message.data['screen'] is String ? message.data['screen'] as String : '',
          ),
        )
      : const Stream.empty();

  @override
  Stream<String> get opened => _opened.stream;

  @override
  Future<void> stop() async {
    if (!_started) return;
    try {
      await _messaging.deleteToken();
    } on Object {
      // Offline: the server forgets the token when Firebase next calls it unregistered.
    }
  }
}
