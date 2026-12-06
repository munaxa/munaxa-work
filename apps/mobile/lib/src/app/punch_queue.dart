import 'dart:convert';
import 'dart:math';

import '../api/work_api.dart';
import '../auth/token_store.dart';
import 'location.dart';

/// A clock-in or clock-out tapped on this phone, with the time it was tapped.
class PendingPunch {
  const PendingPunch({
    required this.kind,
    required this.clientKey,
    required this.tappedAt,
    this.location,
    this.purpose,
  });

  static const kinds = {'clock_in', 'clock_out', 'break_start', 'break_end'};

  factory PendingPunch.fromJson(Map<String, Object?> json) {
    final location = json['location'];
    final read = location is Map<String, Object?> ? PunchLocation.fromJson(location) : null;
    return PendingPunch(
      kind: kinds.contains(json['kind']) ? json['kind'] as String : 'clock_in',
      purpose: json['purpose'] == 'hourly_leave' || json['purpose'] == 'overtime' ? json['purpose'] as String : null,
      clientKey: '${json['clientKey']}',
      tappedAt: DateTime.tryParse('${json['tappedAt']}') ?? DateTime.now(),
      location: read,
    );
  }

  final String kind;

  /// What it was for: `hourly_leave` or `overtime`; `null` for ordinary work and breaks.
  final String? purpose;

  /// Sent with the punch, so a retry after a lost answer is recorded once (the API's idempotency).
  final String clientKey;
  final DateTime tappedAt;

  /// Where the phone was at the tap, when the person allows it. Kept with an unsent punch in the
  /// keystore only until the punch is sent, like the punch itself.
  final PunchLocation? location;

  Map<String, Object?> toJson() => {
    'kind': kind,
    'purpose': ?purpose,
    'clientKey': clientKey,
    'tappedAt': tappedAt.toUtc().toIso8601String(),
    if (location != null) 'location': location!.toJson(),
  };

  static String newKey() {
    final random = Random.secure();
    return List.generate(32, (_) => random.nextInt(16).toRadixString(16)).join();
  }
}

/// What happened to one punch sent to the API.
enum PunchOutcome { recorded, savedOffline, refused }

class PunchResult {
  const PunchResult(this.outcome, [this.reason = '']);
  final PunchOutcome outcome;
  final String reason;
}

/// Punches made with no connection, in the keystore, sent in order when the phone is back online.
///
/// A punch keeps the time the person tapped (`reportedAt`) and says it was captured offline; the
/// server records both and keeps its own receipt time, so a late punch is visible as late (AD-005).
class PunchQueue {
  PunchQueue({required this.store, required this.api});

  final TokenStore store;
  final WorkApi api;

  static const _key = 'punch-queue';

  /// Keeps an unsent queue bounded; a phone offline for weeks is not a punch store.
  static const maxPending = 20;

  List<PendingPunch> pending = const [];

  /// Why the server refused a punch that waited on the phone (outside the work area, say), kept
  /// until the next screen shows it once, so a saved punch never just disappears.
  String? _refusedWhileWaiting;

  /// The last refusal of a waiting punch, once: reading it clears it.
  String? takeRefusal() {
    final reason = _refusedWhileWaiting;
    _refusedWhileWaiting = null;
    return reason;
  }

  Future<void> load() async {
    final raw = await store.preference(_key);
    if (raw == null) {
      pending = const [];
      return;
    }
    try {
      final list = jsonDecode(raw);
      pending = list is List
          ? list.whereType<Map<String, Object?>>().map(PendingPunch.fromJson).toList()
          : const [];
    } on Object {
      pending = const [];
    }
  }

  Future<void> clear() async {
    pending = const [];
    await store.setPreference(_key, null);
  }

  /// Sends a new punch now; with no connection it waits on this phone.
  Future<PunchResult> punch(String kind, {DateTime? at, PunchLocation? location, String? purpose}) async {
    final item = PendingPunch(
      kind: kind,
      purpose: purpose,
      clientKey: PendingPunch.newKey(),
      tappedAt: at ?? DateTime.now(),
      location: location != null && location.valid ? location : null,
    );
    if (pending.isNotEmpty) {
      // Older punches go first, so the server sees them in the order they were tapped.
      await _save([...pending, item]);
      await flush();
      return pending.any((p) => p.clientKey == item.clientKey)
          ? const PunchResult(PunchOutcome.savedOffline)
          : const PunchResult(PunchOutcome.recorded);
    }
    final result = await _send(item, offline: false);
    if (result is ApiOk) return const PunchResult(PunchOutcome.recorded);
    if (result is ApiRefused) return PunchResult(PunchOutcome.refused, result.reason);
    if (result is ApiUnavailable) {
      await _save([...pending, item]);
      return const PunchResult(PunchOutcome.savedOffline);
    }
    return const PunchResult(PunchOutcome.refused);
  }

  /// Sends what is waiting, oldest first, and stops at the first one that cannot be sent yet.
  Future<int> flush() => _flushing ??= _flush().whenComplete(() => _flushing = null);

  /// One flush at a time, so two callers never send the same punch side by side.
  Future<int>? _flushing;

  Future<int> _flush() async {
    var sent = 0;
    while (pending.isNotEmpty) {
      final item = pending.first;
      final result = await _send(item, offline: true);
      if (result is ApiUnavailable || result is ApiSignedOut) break;
      if (result is ApiRefused) _refusedWhileWaiting = result.reason;
      // Recorded, or refused for good (a refusal does not get better by retrying). Removed by its
      // key, because the queue may have been cleared (a sign-out) while it was being sent.
      await _save(pending.where((p) => p.clientKey != item.clientKey).toList());
      sent++;
    }
    return sent;
  }

  Future<ApiResult<Object?>> _send(PendingPunch item, {required bool offline}) =>
      api.post('/me/attendance/events', {
        'kind': item.kind,
        'purpose': ?item.purpose,
        'clientKey': item.clientKey,
        'reportedAt': item.tappedAt.toUtc().toIso8601String(),
        if (offline) 'capturedOffline': true,
        if (item.location != null) 'location': item.location!.toJson(),
      }, (json) => json);

  Future<void> _save(List<PendingPunch> next) async {
    final bounded = next.length > maxPending ? next.sublist(next.length - maxPending) : next;
    pending = List.unmodifiable(bounded);
    await store.setPreference(
      _key,
      bounded.isEmpty ? null : jsonEncode(bounded.map((p) => p.toJson()).toList()),
    );
  }
}
