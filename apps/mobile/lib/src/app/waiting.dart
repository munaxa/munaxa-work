import 'package:app_badge_plus/app_badge_plus.dart';
import 'package:flutter/foundation.dart';

/// One request or claim waiting for this manager's answer, as the bell's list shows it.
@immutable
class WaitingItem {
  const WaitingItem({required this.id, required this.name, required this.detail});

  /// `leave:<id>` or `claim:<id>`, so two lists can be compared.
  final String id;

  /// Who asked.
  final String name;

  /// What they asked for and when, in the person's language.
  final String detail;

  @override
  bool operator ==(Object other) =>
      other is WaitingItem && other.id == id && other.name == name && other.detail == detail;

  @override
  int get hashCode => Object.hash(id, name, detail);
}

/// The mark on the app icon on the phone's home screen (owner, 8 Dec 2026). Replaceable in tests.
///
/// The phone decides how it looks: most Android phones show a dot, Samsung and some others the
/// number, an iPhone the number. Where the phone has no such mark, nothing happens.
abstract class IconBadge {
  Future<void> show(int count);
}

class PhoneIconBadge implements IconBadge {
  const PhoneIconBadge();

  @override
  Future<void> show(int count) async {
    try {
      await AppBadgePlus.updateBadge(count);
    } on Object catch (error) {
      debugPrint('icon badge unavailable: ${error.runtimeType}');
    }
  }
}

class NoIconBadge implements IconBadge {
  const NoIconBadge();

  @override
  Future<void> show(int count) async {}
}
