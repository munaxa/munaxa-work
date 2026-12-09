import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../api/work_api.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';

/// Days before today with a clock-in or clock-out missing (owner, 9 Dec 2026): the employee is told
/// the next morning, and asks HR to add the punch (only HR corrects punches). A day leaves this list
/// once HR has fixed it.
class MissedPunchesScreen extends StatelessWidget {
  const MissedPunchesScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    return Loader<MyAttendance>(
      load: () => app.api.get('/me/attendance', MyAttendance.from),
      builder: (context, result, reload) {
        final missed = result is ApiOk<MyAttendance> ? result.value.missedPunches : const <MissedPunch>[];
        if (result is ApiOk<MyAttendance>) {
          WidgetsBinding.instance.addPostFrameCallback(
            (_) => app.setNotices(unreadAnnouncements: app.unreadAnnouncements, missedPunches: missed.length),
          );
        }
        return SubPage(
          title: s.missedPunches,
          onRefresh: reload,
          children: switch (result) {
            null => const [Skeleton()],
            ApiOk() when missed.isEmpty => [StatusPanel(message: s.noMissedPunches, icon: Icons.check_circle_outline)],
            ApiOk() => [
              Note(s.missedPunchHint),
              const SizedBox(height: 12),
              for (final one in missed)
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: MissedPunchRow(missed: one),
                ),
            ],
            _ => [StatusPanel(message: problemText(app, result), onRetry: reload)],
          },
        );
      },
    );
  }
}

/// One missed punch: which one, and on which day.
class MissedPunchRow extends StatelessWidget {
  const MissedPunchRow({super.key, required this.missed});

  final MissedPunch missed;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    return CardBox(
      child: Row(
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
    );
  }
}
