import 'dart:math' as math;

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
String punchLabel(S s, Punch punch) => punchChoices
    .firstWhere(
      (c) => c.kind == punch.kind && c.purpose == punch.purpose,
      orElse: () => punchChoices.firstWhere((c) => c.kind == punch.kind, orElse: () => punchChoices.first),
    )
    .label(s);

/// The choices on the home page itself, two to a row and all one size, with the likely one chosen
/// already, and the button under them that makes the punch (owner ask 7 Dec 2026: "let the employee
/// choose, then punch from the main page", "make the choices aligned, with the same size").
class PunchPicker extends StatefulWidget {
  const PunchPicker({super.key, required this.suggested, required this.punching, required this.onPunch});

  final PunchChoice suggested;
  final bool punching;
  final void Function(PunchChoice choice) onPunch;

  @override
  State<PunchPicker> createState() => _PunchPickerState();
}

class _PunchPickerState extends State<PunchPicker> {
  PunchChoice? _chosen;

  @override
  void didUpdateWidget(PunchPicker old) {
    super.didUpdateWidget(old);
    // After a punch the likely next one changes: the choice follows it again.
    if (old.suggested.id != widget.suggested.id) _chosen = null;
  }

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final chosen = _chosen ?? widget.suggested;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          header: true,
          child: Text(s.punchWhatFor, style: app.type.small(weight: FontWeight.w600)),
        ),
        const SizedBox(height: 8),
        LayoutBuilder(
          builder: (context, constraints) {
            // Two to a row; one to a row when the reader's text is large, so no label is cut.
            final large = MediaQuery.textScalerOf(context).scale(10) > 15;
            final width = large ? constraints.maxWidth : (constraints.maxWidth - 8) / 2;
            // One size for every choice, tall enough for two lines at the reader's text size.
            final height = math.max(56.0, MediaQuery.textScalerOf(context).scale(20) * 2 + 16);
            return Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final choice in punchChoices)
                  SizedBox(
                    width: width,
                    height: height,
                    child: _ChoiceTile(
                      choice: choice,
                      selected: choice.id == chosen.id,
                      onTap: widget.punching ? null : () => setState(() => _chosen = choice),
                    ),
                  ),
              ],
            );
          },
        ),
        const SizedBox(height: 12),
        OnlineOnly(
          child: FilledButton.icon(
            onPressed: widget.punching ? null : () => widget.onPunch(chosen),
            icon: widget.punching
                ? SizedBox(
                    width: 20,
                    height: 20,
                    child: CircularProgressIndicator(strokeWidth: 2.5, color: Palette.onBand),
                  )
                : Icon(chosen.icon),
            label: Text(s.punchNow(chosen.label(s))),
          ),
        ),
      ],
    );
  }
}

class _ChoiceTile extends StatelessWidget {
  const _ChoiceTile({required this.choice, required this.selected, required this.onTap});

  final PunchChoice choice;
  final bool selected;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    return Semantics(
      button: true,
      selected: selected,
      child: Material(
        color: selected ? Palette.brandTint : Palette.card,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: BorderSide(color: selected ? Palette.brand : Palette.border, width: selected ? 1.5 : 1),
        ),
        child: InkWell(
          borderRadius: BorderRadius.circular(14),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10),
            child: Row(
              children: [
                Container(
                  width: 34,
                  height: 34,
                  decoration: BoxDecoration(
                    color: selected ? Palette.brand : Palette.brandTint,
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Icon(choice.icon, size: 18, color: selected ? Palette.onBand : Palette.brand),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    choice.label(s),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: app.type.small(
                      color: selected ? Palette.brand : Palette.ink,
                      weight: selected ? FontWeight.w700 : FontWeight.w500,
                    ),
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
