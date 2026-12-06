import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../l10n/strings.dart';
import '../../theme/theme.dart';
import 'common.dart';

/// What a tap on the clock is for (owner ask, 6 Dec 2026: "to know what the clock was for"): the
/// day's start and end, a break, stepping out on hourly leave and coming back, and overtime. Each
/// is a clock-in, clock-out or break punch with a purpose the server keeps beside it, so HR sees
/// what every punch was for.
class PunchChoice {
  const PunchChoice(this.id, this.kind, this.icon, {this.purpose});

  final String id;

  /// `clock_in`, `clock_out`, `break_start` or `break_end`.
  final String kind;

  /// `hourly_leave` or `overtime`; `null` for ordinary work and for breaks.
  final String? purpose;
  final IconData icon;

  String label(S s) => switch (id) {
    'work_in' => s.punchWorkIn,
    'work_out' => s.punchWorkOut,
    'break_start' => s.punchBreakStart,
    'break_end' => s.punchBreakEnd,
    'hourly_out' => s.punchHourlyOut,
    'hourly_in' => s.punchHourlyIn,
    'overtime_in' => s.punchOvertimeIn,
    _ => s.punchOvertimeOut,
  };
}

const punchChoices = [
  PunchChoice('work_in', 'clock_in', Icons.login),
  PunchChoice('work_out', 'clock_out', Icons.logout),
  PunchChoice('break_start', 'break_start', Icons.free_breakfast_outlined),
  PunchChoice('break_end', 'break_end', Icons.work_outline),
  PunchChoice('hourly_out', 'clock_out', Icons.directions_walk, purpose: 'hourly_leave'),
  PunchChoice('hourly_in', 'clock_in', Icons.keyboard_return, purpose: 'hourly_leave'),
  PunchChoice('overtime_in', 'clock_in', Icons.more_time, purpose: 'overtime'),
  PunchChoice('overtime_out', 'clock_out', Icons.timer_off_outlined, purpose: 'overtime'),
];

/// The choice that fits where the person is now: back from a break or from hourly leave when they
/// stepped out, the day's end when at work, the day's start otherwise.
PunchChoice suggestedPunch(String? lastKind, String? lastPurpose) {
  final id = switch (lastKind) {
    'clock_in' || 'break_end' => lastPurpose == 'overtime' ? 'overtime_out' : 'work_out',
    'break_start' => 'break_end',
    'clock_out' when lastPurpose == 'hourly_leave' => 'hourly_in',
    _ => 'work_in',
  };
  return punchChoices.firstWhere((c) => c.id == id);
}

/// The label of a punch already made, with what it was for.
String punchLabel(S s, Punch punch) =>
    punchChoices
        .firstWhere(
          (c) => c.kind == punch.kind && c.purpose == punch.purpose,
          orElse: () => punchChoices.firstWhere((c) => c.kind == punch.kind, orElse: () => punchChoices.first),
        )
        .label(s);

/// The sheet of choices, two to a row, with the suggested one marked. Returns the one tapped.
Future<PunchChoice?> showPunchChoices(BuildContext context, {required PunchChoice suggested}) =>
    showModalBottomSheet<PunchChoice>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: Palette.page,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
      builder: (context) {
        final app = AppScope.of(context);
        final s = app.s;
        return SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  decoration: BoxDecoration(color: Palette.border, borderRadius: BorderRadius.circular(2)),
                ),
              ),
              const SizedBox(height: 14),
              Semantics(header: true, child: Text(s.punchWhatFor, style: app.type.title())),
              const SizedBox(height: 12),
              LayoutBuilder(
                builder: (context, constraints) {
                  final width = (constraints.maxWidth - 10) / 2;
                  return Wrap(
                    spacing: 10,
                    runSpacing: 10,
                    children: [
                      for (final choice in punchChoices)
                        SizedBox(
                          width: width,
                          child: _ChoiceTile(
                            choice: choice,
                            suggested: choice.id == suggested.id,
                            onTap: () => Navigator.of(context).pop(choice),
                          ),
                        ),
                    ],
                  );
                },
              ),
            ],
          ),
        );
      },
    );

class _ChoiceTile extends StatelessWidget {
  const _ChoiceTile({required this.choice, required this.suggested, required this.onTap});

  final PunchChoice choice;
  final bool suggested;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    return Semantics(
      button: true,
      selected: suggested,
      child: Material(
        color: suggested ? Palette.brandTint : Palette.card,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(color: suggested ? Palette.brand : Palette.border, width: suggested ? 1.5 : 1),
        ),
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 16),
            child: Column(
              children: [
                Container(
                  width: 48,
                  height: 48,
                  decoration: BoxDecoration(
                    color: suggested ? Palette.brand : Palette.brandTint,
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Icon(choice.icon, color: suggested ? Palette.onBand : Palette.brand),
                ),
                const SizedBox(height: 10),
                Text(
                  choice.label(s),
                  textAlign: TextAlign.center,
                  style: app.type.body(
                    color: suggested ? Palette.brand : Palette.ink,
                    weight: suggested ? FontWeight.w600 : FontWeight.w500,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
