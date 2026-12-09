import 'package:flutter/material.dart';

import '../../app/waiting.dart';
import '../../theme/theme.dart';
import '../screens/announcements_screen.dart';
import '../screens/missed_punches_screen.dart';
import 'common.dart';

/// The bell at the top of Home, for everyone (owner, 9 Dec 2026; for managers since 8 Dec): a red
/// number while anything is unread or waiting. A tap opens Notifications: folders for unread
/// announcements and missed punches, each with its own number, and for a manager the requests and
/// claims waiting for their answer, each opening My team.
class WaitingBell extends StatelessWidget {
  const WaitingBell({super.key, required this.onOpenTeam});

  final VoidCallback onOpenTeam;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final count = app.bellCount;
    final label = count == 0 ? app.s.nothingNew : '${app.s.notifications} ($count)';
    return Semantics(
      button: true,
      label: label,
      excludeSemantics: true,
      child: Tooltip(
        message: label,
        child: InkResponse(
          onTap: () => _open(context),
          radius: 24,
          child: Container(
            width: 44,
            height: 44,
            decoration: BoxDecoration(color: Palette.onBand.withValues(alpha: 0.14), shape: BoxShape.circle),
            child: Center(
              child: Badge(
                isLabelVisible: count > 0,
                label: Text(count > 99 ? '99+' : '$count'),
                backgroundColor: Palette.count,
                textColor: Palette.onCount,
                child: Icon(
                  count > 0 ? Icons.notifications : Icons.notifications_none,
                  color: Palette.onBand,
                  size: 24,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _open(BuildContext context) async {
    final open = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: Palette.page,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
      builder: (_) => const NotificationsSheet(),
    );
    if (!context.mounted) return;
    switch (open) {
      case 'team':
        onOpenTeam();
      case 'announcements':
        await openAnnouncements(context, unreadOnly: true);
      case 'missed':
        await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const MissedPunchesScreen()));
    }
  }
}

/// Notifications: a folder per kind, each with its number, then what waits for a manager.
class NotificationsSheet extends StatelessWidget {
  const NotificationsSheet({super.key});

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    return ConstrainedBox(
      constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.85),
      child: ListView(
        shrinkWrap: true,
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 28),
        children: [
          Center(
            child: Container(
              width: 40,
              height: 4,
              decoration: BoxDecoration(color: Palette.border, borderRadius: BorderRadius.circular(2)),
            ),
          ),
          const SizedBox(height: 16),
          Semantics(header: true, child: Text(s.notifications, style: app.type.heading())),
          const SizedBox(height: 12),
          _Folder(
            icon: Icons.campaign_outlined,
            title: s.announcements,
            count: app.unreadAnnouncements,
            onTap: () => Navigator.of(context).pop('announcements'),
          ),
          const SizedBox(height: 10),
          _Folder(
            icon: Icons.schedule_outlined,
            title: s.missedPunches,
            count: app.missedPunches,
            onTap: () => Navigator.of(context).pop('missed'),
          ),
          if (app.canSeeTeam) ...[const SizedBox(height: 16), const WaitingList()],
        ],
      ),
    );
  }
}

class _Folder extends StatelessWidget {
  const _Folder({required this.icon, required this.title, required this.count, required this.onTap});

  final IconData icon;
  final String title;
  final int count;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final type = AppScope.of(context).type;
    return CardBox(
      onTap: onTap,
      child: Row(
        children: [
          Badge(
            isLabelVisible: count > 0,
            label: Text(count > 99 ? '99+' : '$count'),
            backgroundColor: Palette.count,
            textColor: Palette.onCount,
            child: Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(color: Palette.brandTint, borderRadius: BorderRadius.circular(12)),
              child: Icon(icon, color: Palette.brandText),
            ),
          ),
          const SizedBox(width: 14),
          Expanded(child: Text(title, style: type.strong())),
          Icon(Icons.chevron_right, color: Palette.muted),
        ],
      ),
    );
  }
}

/// What waits for a manager, inside Notifications: who asked, and for what. Answering stays on
/// My team.
class WaitingList extends StatelessWidget {
  const WaitingList({super.key});

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;
    final items = app.waiting;
    void openTeam() => Navigator.of(context).pop('team');
    return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SideBySide(
            main: Semantics(header: true, child: Text(s.waitingForYouTitle(items.length), style: type.heading())),
            trailing: items.isEmpty ? const SizedBox.shrink() : TextButton(onPressed: openTeam, child: Text(s.seeAll)),
          ),
          const SizedBox(height: 8),
          if (items.isEmpty)
            StatusPanel(message: s.nothingToApprove, icon: Icons.check_circle_outline)
          else
            CardBox(
              padding: EdgeInsets.zero,
              child: Column(
                children: [
                  for (final (index, item) in items.indexed) ...[
                    if (index > 0) Divider(height: 1, color: Palette.hairline),
                    _Row(item: item, onTap: openTeam),
                  ],
                ],
              ),
            ),
        ],
    );
  }
}

class _Row extends StatelessWidget {
  const _Row({required this.item, required this.onTap});

  final WaitingItem item;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final type = AppScope.of(context).type;
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        child: Row(
          children: [
            Container(
              width: 8,
              height: 8,
              decoration: BoxDecoration(color: Palette.count, shape: BoxShape.circle),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(item.name, style: type.strong()),
                  const SizedBox(height: 2),
                  Text(item.detail, style: type.small()),
                ],
              ),
            ),
            Icon(Icons.chevron_right, color: Palette.muted),
          ],
        ),
      ),
    );
  }
}
