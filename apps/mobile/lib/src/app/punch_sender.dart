import 'dart:math';

import '../api/work_api.dart';
import '../auth/token_store.dart';
import 'location.dart';

/// What happened to one punch sent to the API.
/// `noConnection`: the phone could not reach the server; `serverError`: the server could not
/// answer. In both the punch was not recorded.
enum PunchOutcome { recorded, noConnection, serverError, refused }

class PunchResult {
  const PunchResult(this.outcome, [this.reason = '']);
  final PunchOutcome outcome;
  final String reason;
}

/// Sends a clock-in or clock-out to the server, there and then.
///
/// **No punching offline (owner, 10 Dec 2026).** A punch is recorded only while the phone reaches
/// the server, at the server's own time. With no connection nothing is saved on the phone and the
/// person is told it was not recorded; a missed punch goes to HR as a request instead. The server
/// refuses a punch saved offline by an older version of the app as well.
class PunchSender {
  PunchSender({required this.store, required this.api});

  final TokenStore store;
  final WorkApi api;

  /// Where older versions of the app kept punches made offline.
  static const _oldQueueKey = 'punch-queue';

  /// Throws away punches an older version of the app saved offline: they are never sent.
  Future<void> discardSavedPunches() => store.setPreference(_oldQueueKey, null);

  /// Sends a punch now. With no connection it is not recorded, and nothing waits on the phone.
  Future<PunchResult> punch(String kind, {PunchLocation? location, String? purpose}) async {
    final result = await api.post('/me/attendance/events', {
      'kind': kind,
      'purpose': ?purpose,
      // Sent once per tap, so a retry after a lost answer is recorded once (the API's idempotency).
      'clientKey': newKey(),
      if (location != null && location.valid) 'location': location.toJson(),
    }, (json) => json);
    return switch (result) {
      ApiOk() => const PunchResult(PunchOutcome.recorded),
      ApiRefused(:final reason) => PunchResult(PunchOutcome.refused, reason),
      ApiServerError() => const PunchResult(PunchOutcome.serverError),
      ApiUnavailable() => const PunchResult(PunchOutcome.noConnection),
      _ => const PunchResult(PunchOutcome.refused),
    };
  }

  static String newKey() {
    final random = Random.secure();
    return List.generate(32, (_) => random.nextInt(16).toRadixString(16)).join();
  }
}
