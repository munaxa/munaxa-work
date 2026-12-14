import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../api/work_api.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';
import 'fix_request_sheet.dart';

/// Days before today with a clock-in or clock-out missing (owner, 9 Dec 2026), and the employee's
/// requests to HR to fix them (owner, 10 Dec 2026). The employee sends the real time and what
/// happened; nothing changes until HR approves. A day leaves the missed list once HR has fixed it.
class MissedPunchesScreen extends StatelessWidget {
  const MissedPunchesScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    return Loader<MyAttendance>(
      load: () => app.api.get('/me/attendance', MyAttendance.from),
      builder: (context, result, reload) {
        final mine = result is ApiOk<MyAttendance> ? result.value : null;
        final missed = mine?.missedPunches ?? const <MissedPunch>[];
        if (mine != null) {
          WidgetsBinding.instance.addPostFrameCallback(
            (_) => app.setNotices(unreadAnnouncements: app.unreadAnnouncements, missedPunches: mine.unasked.length),
          );
        }
        Future<void> ask({String? date, bool clockOut = false}) async {
          if (mine == null) return;
          final sent = await showFixRequestSheet(
            context,
            today: mine.today,
            days: mine.requestDays,
            date: date,
            clockOut: clockOut,
          );
          if (sent == true) await reload();
        }

        return SubPage(
          title: s.missedPunches,
          onRefresh: reload,
          children: switch (result) {
            null => const [Skeleton()],
            ApiOk() when mine != null => [
              if (missed.isEmpty)
                StatusPanel(message: s.noMissedPunches, icon: Icons.check_circle_outline)
              else ...[
                Note(s.missedPunchHint),
                const SizedBox(height: 12),
                for (final one in missed)
                  // A missed day older than the request window cannot be asked about here: say so
                  // instead of opening the request on another day (owner test, 14 Dec 2026).
                  Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: MissedPunchRow(
                      missed: one,
                      asked: mine.asked(one.date, clockOut: one.clockOut),
                      tooOld: !requestableDays(mine.today, mine.requestDays).contains(one.date),
                      canAsk: mine.requestsLeft > 0,
                      onAsk: () => ask(date: one.date, clockOut: one.clockOut),
                    ),
                  ),
              ],
              const SizedBox(height: 8),
              OnlineOnly(
                child: OutlinedButton.icon(
                  key: const Key('ask-hr-punch'),
                  // Dimmed once every missed punch is with HR (owner test, 13 Dec 2026).
                  onPressed: mine.requestsLeft > 0 && !mine.allMissedAsked ? () => ask() : null,
                  icon: Icon(mine.allMissedAsked ? Icons.mark_email_read_outlined : Icons.add_alarm),
                  label: Text(mine.allMissedAsked ? s.missedPunchSent : s.askHrForPunch),
                ),
              ),
              const SizedBox(height: 6),
              Text(
                s.requestsLeft(mine.requestsLeft, mine.requestsPerMonth),
                textAlign: TextAlign.center,
                style: app.type.small(),
              ),
              if (mine.fixRequests.isNotEmpty) ...[
                const SizedBox(height: 20),
                Text(s.myFixRequests, style: app.type.heading()),
                const SizedBox(height: 10),
                for (final request in mine.fixRequests)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: FixRequestRow(request: request, onChanged: reload),
                  ),
              ],
            ],
            _ => [StatusPanel(message: problemText(app, result), onRetry: reload)],
          },
        );
      },
    );
  }
}

/// One missed punch: which one, on which day, and the way to ask HR to fix it.
class MissedPunchRow extends StatelessWidget {
  const MissedPunchRow({
    super.key,
    required this.missed,
    this.asked = false,
    this.tooOld = false,
    this.canAsk = true,
    this.onAsk,
  });

  final MissedPunch missed;

  /// HR already has an open request for this punch.
  final bool asked;

  /// Older than the days a request may be for: HR fixes it directly.
  final bool tooOld;
  final bool canAsk;
  final VoidCallback? onAsk;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    return CardBox(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(missed.clockOut ? Icons.logout : Icons.login, color: Palette.waitInk),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  app.s.missedPunchLine(app.formats.dayLabel(missed.date), clockOut: missed.clockOut),
                  style: app.type.body(),
                ),
              ),
            ],
          ),
          if (onAsk != null) ...[
            const SizedBox(height: 10),
            Align(
              alignment: AlignmentDirectional.centerEnd,
              child: asked
                  ? Pill(app.s.fixRequestState('requested'), tone: PillTone.wait)
                  : tooOld
                  ? Text(app.s.tooOldToAsk, style: app.type.small())
                  : OnlineOnly(
                      child: FilledButton.tonal(onPressed: canAsk ? onAsk : null, child: Text(app.s.askHrToFix)),
                    ),
            ),
          ],
        ],
      ),
    );
  }
}

/// One request to HR: what was asked, HR's answer and note, and taking it back while it waits.
class FixRequestRow extends StatefulWidget {
  const FixRequestRow({super.key, required this.request, required this.onChanged});

  final FixRequest request;
  final Future<void> Function() onChanged;

  @override
  State<FixRequestRow> createState() => _FixRequestRowState();
}

class _FixRequestRowState extends State<FixRequestRow> {
  bool _working = false;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final request = widget.request;
    final tone = switch (request.state) {
      'requested' => PillTone.wait,
      'applied' || 'approved' => PillTone.ok,
      'rejected' => PillTone.danger,
      _ => PillTone.neutral,
    };
    return CardBox(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            s.fixRequestLine(
              app.formats.dayLabel(request.date),
              app.formats.time(request.at),
              clockOut: request.clockOut,
            ),
            style: app.type.body(weight: FontWeight.w600),
          ),
          const SizedBox(height: 4),
          Text(request.reason, style: app.type.small()),
          if (request.decisionNote != null && request.decisionNote!.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(s.hrNote(request.decisionNote!), style: app.type.small()),
          ],
          const SizedBox(height: 8),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Flexible(child: Pill(s.fixRequestState(request.state), tone: tone)),
              if (request.waiting)
                OnlineOnly(
                  child: TextButton(onPressed: _working ? null : _withdraw, child: Text(s.withdrawRequest)),
                ),
            ],
          ),
        ],
      ),
    );
  }

  Future<void> _withdraw() async {
    final app = AppScope.read(context);
    setState(() => _working = true);
    final result = await app.api.post('/me/attendance/corrections/${widget.request.id}/withdrawal', {
      'expectedVersion': widget.request.version,
    }, (json) => json);
    if (!mounted) return;
    setState(() => _working = false);
    if (result is! ApiOk) {
      showToast(context, problemText(app, result));
      return;
    }
    await widget.onChanged();
  }
}
