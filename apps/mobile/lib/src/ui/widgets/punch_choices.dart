import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../l10n/strings.dart';
import '../../theme/theme.dart';
import 'common.dart';
import 'time_card.dart';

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
String punchLabel(S s, Punch punch) => punchChoices
    .firstWhere(
      (c) => c.kind == punch.kind && c.purpose == punch.purpose,
      orElse: () => punchChoices.firstWhere((c) => c.kind == punch.kind, orElse: () => punchChoices.first),
    )
    .label(s);

/// The choices on the home page itself, two to a row and all one size, with the likely one chosen
/// already, and the button under them that makes the punch (owner ask 7 Dec 2026: "let the employee
/// choose, then punch from the main page", "make the choices aligned, with the same size").
/// The punch on the time card (owner, 16 Dec 2026): one big white button with the likely punch,
/// and a round ••• button beside it that lists all eight. Choosing one there puts it on the big
/// button; nothing is sent until the big button is pressed.
class PunchPicker extends StatelessWidget {
  const PunchPicker({
    super.key,
    required this.chosen,
    required this.punching,
    required this.onPunch,
    required this.onChoose,
  });

  /// The punch on the big button: the likely one, or the one picked under •••.
  final PunchChoice chosen;
  final bool punching;
  final void Function(PunchChoice choice) onPunch;
  final ValueChanged<PunchChoice> onChoose;

  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context).s;
    return OnlineOnly(
      child: Row(
        children: [
          Expanded(
            child: HeroButton(
              key: const Key('punch-button'),
              label: s.punchNow(chosen.label(s)),
              icon: chosen.icon,
              busy: punching,
              onPressed: () => onPunch(chosen),
            ),
          ),
          const SizedBox(width: 10),
          GlassCircle(
            key: const Key('punch-more'),
            size: 60,
            label: s.punchWhatFor,
            onTap: punching
                ? null
                : () async {
                    final picked = await showPunchChoices(context, chosen: chosen);
                    if (picked != null) onChoose(picked);
                  },
            child: Icon(Icons.more_horiz, color: Palette.onBand, size: 28),
          ),
        ],
      ),
    );
  }
}

/// All eight punches in a sheet, the one on the big button ticked.
Future<PunchChoice?> showPunchChoices(BuildContext context, {required PunchChoice chosen}) {
  return showModalBottomSheet<PunchChoice>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    showDragHandle: true,
    builder: (context) {
      final app = AppScope.of(context);
      final s = app.s;
      return SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsetsDirectional.only(start: 4, bottom: 10),
              child: Semantics(header: true, child: Text(s.punchWhatFor, style: app.type.heading())),
            ),
            CardBox(
              padding: EdgeInsets.zero,
              child: Column(
                children: [
                  for (final (i, choice) in punchChoices.indexed) ...[
                    if (i > 0) Divider(height: 1, indent: 64, color: Palette.hairline),
                    _ChoiceRow(
                      choice: choice,
                      selected: choice.id == chosen.id,
                      onTap: () => Navigator.of(context).pop(choice),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      );
    },
  );
}

class _ChoiceRow extends StatelessWidget {
  const _ChoiceRow({required this.choice, required this.selected, required this.onTap});

  final PunchChoice choice;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    return Semantics(
      button: true,
      selected: selected,
      child: InkWell(
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 56),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
            child: Row(
              children: [
                Container(
                  width: 36,
                  height: 36,
                  decoration: BoxDecoration(
                    color: selected ? Palette.brand : Palette.brandTint,
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Icon(choice.icon, size: 19, color: selected ? Palette.onBand : Palette.brand),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Text(
                    choice.label(app.s),
                    style: app.type.body(weight: selected ? FontWeight.w700 : FontWeight.w500),
                  ),
                ),
                if (selected) Icon(Icons.check_rounded, color: Palette.brandText),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
