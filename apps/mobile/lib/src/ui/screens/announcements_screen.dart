import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../api/work_api.dart';
import '../../app/app_state.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';

/// Company announcements HR sends (owner, 8 Dec 2026, as drawn): a card on Home under the clock-in
/// card while one is unopened, the whole list behind "See all" with a red dot on unread ones, and
/// one announcement in full. Opening one marks it read for this reader only; HR never sees who read
/// it (owner: no read count).

/// The reader's announcements, newest first.
Future<ApiResult<List<Announcement>>> loadAnnouncements(AppState app) =>
    app.api.get('/me/announcements', Announcement.list);

/// Opens one announcement in full and marks it read.
Future<void> openAnnouncement(BuildContext context, Announcement announcement) async {
  final app = AppScope.read(context);
  if (!announcement.read) {
    await app.api.post('/me/announcements/${Uri.encodeComponent(announcement.id)}/read', const {}, (_) => true);
  }
  if (!context.mounted) return;
  await Navigator.of(context).push(
    MaterialPageRoute<void>(builder: (_) => AnnouncementScreen(announcement: announcement.opened())),
  );
}

/// Opens the whole list.
Future<void> openAnnouncements(BuildContext context) =>
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const AnnouncementsScreen()));

/// The red dot of an unread announcement.
class UnreadDot extends StatelessWidget {
  const UnreadDot({super.key, required this.visible});

  final bool visible;

  @override
  Widget build(BuildContext context) => Semantics(
    label: visible ? AppScope.read(context).s.announcementUnread : null,
    child: Container(
      width: 9,
      height: 9,
      margin: const EdgeInsetsDirectional.only(top: 6, end: 10),
      decoration: BoxDecoration(color: visible ? Palette.count : Colors.transparent, shape: BoxShape.circle),
    ),
  );
}

class _Megaphone extends StatelessWidget {
  const _Megaphone({this.size = 40});

  final double size;

  @override
  Widget build(BuildContext context) => Container(
    width: size,
    height: size,
    decoration: BoxDecoration(color: Palette.brand, borderRadius: BorderRadius.circular(size / 4)),
    child: Icon(Icons.campaign_outlined, color: Palette.onBand, size: size * 0.55),
  );
}

String _firstLines(String text) => text.replaceAll(RegExp(r'\s+'), ' ').trim();

/// Home's card: the newest unopened announcement, with "See all". Nothing when all are opened.
class AnnouncementHomeCard extends StatelessWidget {
  const AnnouncementHomeCard({super.key, required this.announcements, required this.onChanged});

  final List<Announcement> announcements;

  /// Called after the reader opened one or came back from the list, so Home loads again.
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final unread = announcements.where((one) => !one.read).toList();
    if (unread.isEmpty) return const SizedBox.shrink();
    final newest = unread.first;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsetsDirectional.only(top: 18, bottom: 8, start: 2),
          child: Row(
            children: [
              Expanded(
                child: Semantics(header: true, child: Text(s.announcements, style: app.type.heading())),
              ),
              TextButton(
                onPressed: () async {
                  await openAnnouncements(context);
                  onChanged();
                },
                child: Text(s.seeAll, style: app.type.small(color: Palette.brandText, weight: FontWeight.w600)),
              ),
            ],
          ),
        ),
        DecoratedBox(
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: Palette.brand.withValues(alpha: 0.35)),
          ),
          child: CardBox(
            onTap: () async {
              await openAnnouncement(context, newest);
              onChanged();
            },
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const _Megaphone(),
                const SizedBox(width: 12),
                Expanded(child: _Summary(announcement: newest, lines: 2)),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _Summary extends StatelessWidget {
  const _Summary({required this.announcement, required this.lines});

  final Announcement announcement;
  final int lines;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final language = app.language;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(announcement.title.inLanguage(language) ?? '', style: app.type.strong()),
        const SizedBox(height: 4),
        Text(
          _firstLines(announcement.body.inLanguage(language) ?? ''),
          maxLines: lines,
          overflow: TextOverflow.ellipsis,
          style: app.type.small(color: Palette.muted),
        ),
        const SizedBox(height: 6),
        Text(
          '${app.s.announcementFrom} · ${app.formats.dayTime(announcement.sentAt)}',
          style: app.type.tiny(color: Palette.muted),
        ),
      ],
    );
  }
}

/// Every announcement meant for the reader: new ones first, then earlier ones.
class AnnouncementsScreen extends StatelessWidget {
  const AnnouncementsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    return Loader<List<Announcement>>(
      load: () => loadAnnouncements(app),
      builder: (context, result, reload) {
        Widget row(Announcement one) => Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: CardBox(
            onTap: () async {
              await openAnnouncement(context, one);
              await reload();
            },
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                UnreadDot(visible: !one.read),
                Expanded(child: _Summary(announcement: one, lines: 2)),
              ],
            ),
          ),
        );
        final all = result is ApiOk<List<Announcement>> ? result.value : const <Announcement>[];
        final fresh = all.where((one) => !one.read).toList();
        final earlier = all.where((one) => one.read).toList();
        return SubPage(
          title: s.announcements,
          onRefresh: reload,
          children: switch (result) {
            null => const [Skeleton()],
            ApiOk() when all.isEmpty => [StatusPanel(message: s.noAnnouncements, icon: Icons.campaign_outlined)],
            ApiOk() => [
              if (fresh.isNotEmpty) ...[SectionTitle(s.announcementsNew), ...fresh.map(row)],
              if (earlier.isNotEmpty) ...[SectionTitle(s.announcementsEarlier), ...earlier.map(row)],
            ],
            _ => [StatusPanel(message: problemText(app, result), onRetry: reload)],
          },
        );
      },
    );
  }
}

/// One announcement in full.
class AnnouncementScreen extends StatelessWidget {
  const AnnouncementScreen({super.key, required this.announcement});

  final Announcement announcement;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final language = app.language;
    return SubPage(
      title: app.s.announcement,
      children: [
        const SizedBox(height: 8),
        const Align(alignment: AlignmentDirectional.centerStart, child: _Megaphone(size: 48)),
        const SizedBox(height: 14),
        Text(announcement.title.inLanguage(language) ?? '', style: app.type.title()),
        const SizedBox(height: 8),
        Text(
          '${app.s.announcementFrom} · ${app.formats.dayTime(announcement.sentAt)}',
          style: app.type.small(color: Palette.muted),
        ),
        const SizedBox(height: 16),
        SelectableText(announcement.body.inLanguage(language) ?? '', style: app.type.body()),
      ],
    );
  }
}
