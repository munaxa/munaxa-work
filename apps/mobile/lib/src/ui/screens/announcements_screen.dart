import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../api/work_api.dart';
import '../../app/app_state.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';

/// Company announcements HR sends.
///
/// Owner, 8 Dec 2026: a card on Home, the list, one in full; opening one marks it read for this
/// reader only, and HR never sees who read it. Owner, 9 Dec 2026: an announcement is never lost once
/// read. Home keeps its own card with "All announcements" (read ones included); the bell keeps only
/// the unread ones. Every announcement shows both languages, English above Arabic (Arabic right to
/// left), whatever the app's language. The cards take ideas from a reference the owner sent (icon,
/// title, how long ago, two lines, "View more" opening in place, a cross to mark it read), drawn in
/// Munaxa Work's own colours.

/// The reader's announcements, newest first.
Future<ApiResult<List<Announcement>>> loadAnnouncements(AppState app) =>
    app.api.get('/me/announcements', Announcement.list);

Future<void> _markRead(AppState app, Announcement announcement) async {
  if (announcement.read) return;
  await app.api.post('/me/announcements/${Uri.encodeComponent(announcement.id)}/read', const {}, (_) => true);
}

/// Opens one announcement in full and marks it read.
Future<void> openAnnouncement(BuildContext context, Announcement announcement) async {
  final app = AppScope.read(context);
  await _markRead(app, announcement);
  if (!context.mounted) return;
  await Navigator.of(
    context,
  ).push(MaterialPageRoute<void>(builder: (_) => AnnouncementScreen(announcement: announcement.opened())));
}

/// Opens the list: every announcement, or only the unread ones (from the bell).
Future<void> openAnnouncements(BuildContext context, {bool unreadOnly = false}) =>
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => AnnouncementsScreen(unreadOnly: unreadOnly)));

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

class Megaphone extends StatelessWidget {
  const Megaphone({super.key, this.size = 40});

  final double size;

  @override
  Widget build(BuildContext context) => Container(
    width: size,
    height: size,
    decoration: BoxDecoration(color: Palette.brandTint, borderRadius: BorderRadius.circular(size / 4)),
    child: Icon(Icons.campaign_outlined, color: Palette.brandText, size: size * 0.55),
  );
}

String _oneLine(String text) => text.replaceAll(RegExp(r'\s+'), ' ').trim();

/// One language of an announcement, as HR wrote it.
class _Part {
  const _Part(this.arabic, this.title, this.body);

  final bool arabic;
  final String title;
  final String body;
}

/// English first, then Arabic, each only when HR wrote it (owner, 9 Dec 2026).
List<_Part> _parts(Announcement announcement) => [
  for (final arabic in [false, true])
    if (((arabic ? announcement.title.ar : announcement.title.en) ?? '').isNotEmpty ||
        ((arabic ? announcement.body.ar : announcement.body.en) ?? '').isNotEmpty)
      _Part(
        arabic,
        (arabic ? announcement.title.ar : announcement.title.en) ?? '',
        (arabic ? announcement.body.ar : announcement.body.en) ?? '',
      ),
];

/// Text in its own language's direction, whatever the app's.
Widget _directed(_Part part, Widget child) => Directionality(
  textDirection: part.arabic ? TextDirection.rtl : TextDirection.ltr,
  child: Align(alignment: AlignmentDirectional.centerStart, child: child),
);

/// Every title HR wrote, English above Arabic.
class AnnouncementTitles extends StatelessWidget {
  const AnnouncementTitles({super.key, required this.announcement, this.large = false});

  final Announcement announcement;
  final bool large;

  @override
  Widget build(BuildContext context) {
    final type = AppScope.of(context).type;
    final style = large ? type.title() : type.strong();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final part in _parts(announcement))
          if (part.title.isNotEmpty) _directed(part, Text(part.title, style: style)),
      ],
    );
  }
}

/// Every message HR wrote, English above Arabic, in full.
class AnnouncementBodies extends StatelessWidget {
  const AnnouncementBodies({super.key, required this.announcement, this.withTitles = false});

  final Announcement announcement;

  /// The Arabic title above the Arabic text, when the titles are not already shown together.
  final bool withTitles;

  @override
  Widget build(BuildContext context) {
    final type = AppScope.of(context).type;
    final parts = _parts(announcement);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final (index, part) in parts.indexed) ...[
          if (index > 0) Divider(height: 24, color: Palette.hairline),
          if (withTitles && index > 0 && part.title.isNotEmpty) _directed(part, Text(part.title, style: type.strong())),
          _directed(part, SelectableText(part.body, style: type.body())),
        ],
      ],
    );
  }
}

/// One announcement as a card: icon, titles, how long ago, two lines, "View more" opening it in
/// place (which marks it read), and a cross that marks it read without opening it.
class AnnouncementCard extends StatefulWidget {
  const AnnouncementCard({super.key, required this.announcement, required this.onChanged, this.dismissible = true});

  final Announcement announcement;

  /// After it was marked read, so the list loads again.
  final Future<void> Function() onChanged;

  /// Whether the cross shows (an unread one only).
  final bool dismissible;

  @override
  State<AnnouncementCard> createState() => _AnnouncementCardState();
}

class _AnnouncementCardState extends State<AnnouncementCard> {
  bool _open = false;
  bool _marked = false;

  Future<void> _toggle() async {
    final app = AppScope.read(context);
    setState(() => _open = !_open);
    if (_open && !widget.announcement.read && !_marked) {
      _marked = true;
      await _markRead(app, widget.announcement);
      app.setNotices(
        unreadAnnouncements: app.unreadAnnouncements > 0 ? app.unreadAnnouncements - 1 : 0,
        missedPunches: app.missedPunches,
      );
    }
  }

  Future<void> _dismiss() async {
    final app = AppScope.read(context);
    await _markRead(app, widget.announcement);
    await widget.onChanged();
  }

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;
    final one = widget.announcement;
    final first = _parts(one).firstOrNull;
    return CardBox(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              UnreadDot(visible: !one.read),
              const Megaphone(),
              const SizedBox(width: 12),
              Expanded(child: AnnouncementTitles(announcement: one)),
              const SizedBox(width: 8),
              Text(s.ago(one.sentAt), style: type.tiny()),
              if (widget.dismissible && !one.read)
                OnlineOnly(
                  child: IconButton(
                    tooltip: s.markRead,
                    visualDensity: VisualDensity.compact,
                    onPressed: _dismiss,
                    icon: Icon(Icons.close, size: 18, color: Palette.muted),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 10),
          if (_open)
            AnnouncementBodies(announcement: one, withTitles: false)
          else if (first != null)
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(color: Palette.neutralBg, borderRadius: BorderRadius.circular(12)),
              child: _directed(
                first,
                Text(
                  _oneLine(first.body),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: type.small(color: Palette.neutralInk),
                ),
              ),
            ),
          Center(
            child: TextButton(onPressed: _toggle, child: Text(_open ? s.viewLess : s.viewMore)),
          ),
        ],
      ),
    );
  }
}

/// Home's own card (owner, 9 Dec 2026: it stays): the newest announcement, read or not, and
/// "All announcements". Nothing until the company has sent one.
class AnnouncementHomeCard extends StatelessWidget {
  const AnnouncementHomeCard({super.key, required this.announcements, required this.onChanged});

  final List<Announcement> announcements;

  /// Called after the reader opened one or came back from the list, so Home loads again.
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    if (announcements.isEmpty) return const SizedBox.shrink();
    final newest = announcements.firstWhere((one) => !one.read, orElse: () => announcements.first);
    final first = _parts(newest).firstOrNull;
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
                child: Text(
                  s.allAnnouncements,
                  style: app.type.small(color: Palette.brandText, weight: FontWeight.w600),
                ),
              ),
            ],
          ),
        ),
        DecoratedBox(
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: Palette.brand.withValues(alpha: newest.read ? 0.15 : 0.35)),
          ),
          child: CardBox(
            onTap: () async {
              await openAnnouncement(context, newest);
              onChanged();
            },
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                UnreadDot(visible: !newest.read),
                const Megaphone(),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      AnnouncementTitles(announcement: newest),
                      const SizedBox(height: 4),
                      if (first != null)
                        _directed(
                          first,
                          Text(
                            _oneLine(first.body),
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: app.type.small(color: Palette.muted),
                          ),
                        ),
                      const SizedBox(height: 6),
                      Text(
                        '${s.announcementFrom} · ${s.ago(newest.sentAt)}',
                        style: app.type.tiny(color: Palette.muted),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

/// The announcements meant for the reader: all of them, new ones first, or only the unread ones.
class AnnouncementsScreen extends StatelessWidget {
  const AnnouncementsScreen({super.key, this.unreadOnly = false});

  /// From the bell, which keeps only what is unread (owner, 9 Dec 2026).
  final bool unreadOnly;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    return Loader<List<Announcement>>(
      load: () => loadAnnouncements(app),
      builder: (context, result, reload) {
        Widget card(Announcement one) => Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: AnnouncementCard(key: ValueKey(one.id), announcement: one, onChanged: reload),
        );
        final all = result is ApiOk<List<Announcement>> ? result.value : const <Announcement>[];
        final fresh = all.where((one) => !one.read).toList();
        final earlier = all.where((one) => one.read).toList();
        if (result is ApiOk<List<Announcement>>) {
          WidgetsBinding.instance.addPostFrameCallback(
            (_) => app.setNotices(unreadAnnouncements: fresh.length, missedPunches: app.missedPunches),
          );
        }
        return SubPage(
          title: s.announcements,
          onRefresh: reload,
          children: switch (result) {
            null => const [Skeleton()],
            ApiOk() when all.isEmpty => [StatusPanel(message: s.noAnnouncements, icon: Icons.campaign_outlined)],
            ApiOk() when unreadOnly && fresh.isEmpty => [
              StatusPanel(message: s.noNewAnnouncements, icon: Icons.campaign_outlined),
              Center(
                child: TextButton(
                  onPressed: () => Navigator.of(
                    context,
                  ).pushReplacement(MaterialPageRoute<void>(builder: (_) => const AnnouncementsScreen())),
                  child: Text(s.allAnnouncements),
                ),
              ),
            ],
            ApiOk() when unreadOnly => fresh.map(card).toList(),
            ApiOk() => [
              if (fresh.isNotEmpty) ...[SectionTitle(s.announcementsNew), ...fresh.map(card)],
              if (earlier.isNotEmpty) ...[SectionTitle(s.announcementsEarlier), ...earlier.map(card)],
            ],
            _ => [StatusPanel(message: problemText(app, result), onRetry: reload)],
          },
        );
      },
    );
  }
}

/// One announcement in full: English above Arabic.
class AnnouncementScreen extends StatelessWidget {
  const AnnouncementScreen({super.key, required this.announcement});

  final Announcement announcement;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    return SubPage(
      title: app.s.announcement,
      children: [
        const SizedBox(height: 8),
        const Align(alignment: AlignmentDirectional.centerStart, child: Megaphone(size: 48)),
        const SizedBox(height: 14),
        AnnouncementTitles(announcement: announcement, large: true),
        const SizedBox(height: 8),
        Text(
          '${app.s.announcementFrom} · ${app.formats.dayTime(announcement.sentAt)}',
          style: app.type.small(color: Palette.muted),
        ),
        const SizedBox(height: 16),
        AnnouncementBodies(announcement: announcement),
      ],
    );
  }
}
