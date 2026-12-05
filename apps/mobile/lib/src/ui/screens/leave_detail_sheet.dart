import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';
import '../widgets/leave_widgets.dart';

/// One approval step as the employee sees it: who, and where it stands.
class StepLine {
  const StepLine({required this.step, this.decision, this.current = false});

  final String step;
  final StepDecision? decision;

  /// Whether the request waits on this step now.
  final bool current;
}

/// The steps of the employee's own request, in order, with each one's answer or "waiting".
/// A rule without named steps has one step: the direct manager.
List<StepLine> stepLines(LeaveRequest request) {
  if (request.approvalSteps.isEmpty) {
    final last = request.finalDecision;
    return [
      StepLine(
        step: 'line_manager',
        decision: last == null ? null : StepDecision(step: 'line_manager', decision: last.decision, decidedAt: last.decidedAt),
        current: request.waiting,
      ),
    ];
  }
  final current = request.waiting ? (request.awaiting ?? request.approvalSteps.first) : null;
  final decided = request.stepDecisions.length;
  return [
    for (final (i, step) in request.approvalSteps.indexed)
      StepLine(
        step: step,
        decision: i < decided ? request.stepDecisions[i] : null,
        current: i == decided && step == current,
      ),
  ];
}

/// The employee's own leave request: dates, days, who approves it in order and each step's
/// status, the approver's note, and a cancel button while it can still be cancelled (owner test,
/// 5 Dec 2026). Returns `true` when the employee asks to cancel.
Future<bool?> showLeaveDetailSheet(
  BuildContext context, {
  required LeaveRequest request,
  required List<LeaveType> types,
  EmploymentSummary? manager,
}) => showModalBottomSheet<bool>(
  context: context,
  isScrollControlled: true,
  useSafeArea: true,
  backgroundColor: Palette.page,
  shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
  builder: (_) => LeaveDetail(request: request, types: types, manager: manager),
);

class LeaveDetail extends StatelessWidget {
  const LeaveDetail({super.key, required this.request, required this.types, this.manager});

  final LeaveRequest request;
  final List<LeaveType> types;
  final EmploymentSummary? manager;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;
    final name = leaveTypeName(app, types, request.leaveTypeId);
    final managerName = manager?.name.inLanguage(app.language);

    String who(String step) => switch (step) {
      'hr' => s.stepHr,
      'company_doctor' => s.stepDoctor,
      _ => managerName == null ? s.stepDirectManager : '${s.stepDirectManager} · $managerName',
    };

    (String, PillTone, IconData) status(StepLine line) {
      final decision = line.decision;
      if (decision != null) {
        final day = decision.decidedAt == null ? '' : app.formats.shortDay(decision.decidedAt!);
        return decision.approved
            ? (day.isEmpty ? s.stateApproved : s.approvedOn(day), PillTone.ok, Icons.check_circle)
            : (day.isEmpty ? s.stateDeclined : s.declinedOn(day), PillTone.danger, Icons.cancel);
      }
      if (line.current) return (s.stepWaiting, PillTone.wait, Icons.hourglass_top);
      if (request.waiting) return (s.stepNotYet, PillTone.neutral, Icons.radio_button_unchecked);
      return (s.stepNotReached, PillTone.neutral, Icons.remove_circle_outline);
    }

    final lines = stepLines(request);
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SideBySide(
            main: Text(name, style: type.heading()),
            trailing: leaveStatePill(app, request),
          ),
          const SizedBox(height: 4),
          Text(
            [
              app.formats.range(request.fromDate, request.toDate),
              if (request.totalMinutes > 0) app.formats.leaveLength(request.totalMinutes, hourly: request.hourly),
            ].join(' · '),
            style: type.small(),
          ),
          SectionTitle(s.approvals),
          CardBox(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            child: Column(
              children: [
                for (final (i, line) in lines.indexed) ...[
                  if (i > 0) const Divider(height: 12, color: Palette.hairline),
                  () {
                    final (label, tone, icon) = status(line);
                    final ink = switch (tone) {
                      PillTone.ok => Palette.okInk,
                      PillTone.danger => Palette.danger,
                      PillTone.wait => Palette.waitInk,
                      _ => Palette.muted,
                    };
                    return Padding(
                      padding: const EdgeInsets.symmetric(vertical: 6),
                      child: Row(
                        children: [
                          Icon(icon, color: ink, size: 22),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text('${i + 1}. ${who(line.step)}', style: type.body()),
                                Text(label, style: type.small(color: ink)),
                              ],
                            ),
                          ),
                        ],
                      ),
                    );
                  }(),
                ],
              ],
            ),
          ),
          if (request.comment != null && request.comment!.trim().isNotEmpty) ...[
            SectionTitle(s.approverNote),
            CardBox(child: Text(request.comment!, style: type.body())),
          ],
          if (request.canWithdraw) ...[
            const SizedBox(height: 20),
            OutlinedButton.icon(
              onPressed: () => Navigator.pop(context, true),
              style: OutlinedButton.styleFrom(foregroundColor: Palette.danger),
              icon: const Icon(Icons.close),
              label: Text(s.cancelRequest),
            ),
          ],
        ],
      ),
    );
  }
}
