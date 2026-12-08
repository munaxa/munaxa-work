import 'package:flutter/material.dart';

import '../../app/waiting.dart';
import '../../theme/theme.dart';
import 'common.dart';

/// The bell at the top of Home for a manager (owner, 8 Dec 2026): a red number while requests or
/// claims wait for their answer; a tap lists them, and each one, or "See all", opens My team,
/// where they are answered.
class WaitingBell extends StatelessWidget {
  const WaitingBell({super.key, required this.onOpenTeam});

  final VoidCallback onOpenTeam;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final count = app.waiting.length;
    final label = count == 0 ? app.s.nothingWaiting : app.s.waitingForYou(count);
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
    final open = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: Palette.page,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
      builder: (_) => const WaitingList(),
    );
    if (open == true) onOpenTeam();
  }
}

/// What the bell lists: who asked, and for what. Answering stays on My team.
class WaitingList extends StatelessWidget {
  const WaitingList({super.key});

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;
    final items = app.waiting;
    void openTeam() => Navigator.of(context).pop(true);
    return ConstrainedBox(
      constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.8),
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
      ),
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
