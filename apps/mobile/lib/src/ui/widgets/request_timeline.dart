import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../app/app_state.dart';
import '../../theme/theme.dart';
import 'common.dart';
import 'leave_widgets.dart';

Pill letterStatePill(AppState app, LetterRequest letter) {
  final s = app.s;
  if (letter.waiting) return Pill(s.stateWaiting, tone: PillTone.wait);
  if (letter.preparing) return Pill(s.letterPreparing, tone: PillTone.info);
  if (letter.ready) return Pill(s.letterReady, tone: PillTone.ok);
  if (letter.declined) return Pill(s.stateDeclined, tone: PillTone.danger);
  return Pill(s.stateEnded);
}

/// One of my requests, whatever it asks for: leave or a letter, in one list, newest first.
class RecentRequest {
  const RecentRequest({
    required this.icon,
    required this.title,
    required this.detail,
    required this.pill,
    required this.open,
    this.when,
  });

  factory RecentRequest.leave(AppState app, LeaveRequest request, List<LeaveType> types) => RecentRequest(
    icon: Icons.event_outlined,
    title: leaveTypeName(app, types, request.leaveTypeId),
    detail: [
      app.formats.range(request.fromDate, request.toDate),
      if (request.totalMinutes > 0) app.formats.leaveLength(request.totalMinutes, hourly: request.hourly),
    ].join(' · '),
    pill: leaveStatePill(app, request),
    when: request.requestedAt,
    open: !request.ended && !request.declined,
  );

  factory RecentRequest.letter(AppState app, LetterRequest letter) => RecentRequest(
    icon: Icons.description_outlined,
    title: letter.name.inLanguage(app.language) ?? app.s.letter,
    detail: [
      if (letter.referenceNumber != null) app.s.reference(letter.referenceNumber!),
      if (letter.referenceNumber == null && letter.purpose != null) letter.purpose!,
    ].join(' · '),
    pill: letterStatePill(app, letter),
    when: letter.requestedAt,
    open: !letter.ended && !letter.declined,
  );

  final IconData icon;
  final String title;
  final String detail;
  final Pill pill;
  final DateTime? when;

  /// Still in progress or granted, as opposed to withdrawn or declined.
  final bool open;

  /// Leave and letters together, newest first.
  static List<RecentRequest> merge(
    AppState app, {
    required List<LeaveRequest> leave,
    required List<LeaveType> types,
    required List<LetterRequest> letters,
  }) {
    final all = [
      for (final request in leave) RecentRequest.leave(app, request, types),
      for (final letter in letters) RecentRequest.letter(app, letter),
    ];
    final epoch = DateTime.fromMillisecondsSinceEpoch(0);
    all.sort((a, b) => (b.when ?? epoch).compareTo(a.when ?? epoch));
    return all;
  }
}

/// My requests as a timeline: a dot and a line down the side, each request with its state.
class RequestTimeline extends StatelessWidget {
  const RequestTimeline({super.key, required this.items});

  final List<RecentRequest> items;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (var i = 0; i < items.length; i++) _TimelineRow(item: items[i], last: i == items.length - 1),
      ],
    );
  }
}

class _TimelineRow extends StatelessWidget {
  const _TimelineRow({required this.item, required this.last});

  final RecentRequest item;
  final bool last;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final type = app.type;
    final when = item.when;
    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SizedBox(
            width: 34,
            child: Column(
              children: [
                const SizedBox(height: 6),
                Container(
                  width: 30,
                  height: 30,
                  decoration: const BoxDecoration(color: Palette.brandTint, shape: BoxShape.circle),
                  child: Icon(item.icon, size: 16, color: Palette.brand),
                ),
                if (!last) Expanded(child: Container(width: 2, color: Palette.hairline)),
              ],
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Padding(
              padding: EdgeInsets.only(top: 4, bottom: last ? 0 : 14),
              child: SideBySide(
                crossAxisAlignment: CrossAxisAlignment.start,
                main: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(item.title, style: type.strong()),
                    if (item.detail.isNotEmpty) Text(item.detail, style: type.small()),
                    if (when != null) Text(app.s.askedOn(app.formats.shortDay(when)), style: type.tiny()),
                  ],
                ),
                trailing: item.pill,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
