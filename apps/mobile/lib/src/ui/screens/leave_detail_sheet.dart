import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../l10n/formats.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';
import '../widgets/document_viewer.dart';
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
        decision: last == null
            ? null
            : StepDecision(step: 'line_manager', decision: last.decision, decidedAt: last.decidedAt),
        current: request.waiting,
      ),
    ];
  }
  return orderedStepLines(
    steps: request.approvalSteps,
    decisions: request.stepDecisions,
    waiting: request.waiting,
    awaiting: request.awaiting,
  );
}

/// Steps named in order, each with its answer, the one waiting now, and the rest "not yet".
/// Leave and claims share it (Work ADR-0085, ADR-0087).
List<StepLine> orderedStepLines({
  required List<String> steps,
  required List<StepDecision> decisions,
  required bool waiting,
  String? awaiting,
}) {
  if (steps.isEmpty) return const [];
  final current = waiting ? (awaiting ?? steps.first) : null;
  final decided = decisions.length;
  return [
    for (final (i, step) in steps.indexed)
      StepLine(step: step, decision: i < decided ? decisions[i] : null, current: i == decided && step == current),
  ];
}

/// A claim's steps (Work ADR-0087): always named, by the claim's type.
List<StepLine> claimStepLines(Claim claim) => orderedStepLines(
  steps: claim.approvalSteps,
  decisions: claim.stepDecisions,
  waiting: claim.waiting,
  awaiting: claim.awaiting,
);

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
          if (request.hasDocument)
            DocumentsButton(
              files: () =>
                  app.api.get('/me/leave/requests/${Uri.encodeComponent(request.id)}/documents', AttachedFile.list),
              filePath: '/me/leave/requests/${Uri.encodeComponent(request.id)}/document',
            ),
          SectionTitle(s.approvals),
          ApprovalSteps(
            lines: lines,
            waiting: request.waiting,
            managerName: managerName,
            deciderName: deciderName(app, manager),
          ),
          if (request.comment != null && request.comment!.trim().isNotEmpty) ...[
            SectionTitle(s.approverNote),
            CardBox(child: Text(request.comment!, style: type.body())),
          ],
          if (request.canWithdraw) ...[
            const SizedBox(height: 20),
            OnlineOnly(
              child: OutlinedButton.icon(
                onPressed: () => Navigator.pop(context, true),
                style: OutlinedButton.styleFrom(foregroundColor: Palette.danger),
                icon: const Icon(Icons.close),
                label: Text(s.cancelRequest),
              ),
            ),
          ],
          if (request.canCancelApproved(Formats.civil(DateTime.now()))) ...[
            const SizedBox(height: 20),
            OnlineOnly(
              child: OutlinedButton.icon(
                onPressed: () => Navigator.pop(context, true),
                style: OutlinedButton.styleFrom(foregroundColor: Palette.danger),
                icon: const Icon(Icons.work_outline),
                label: Text(s.cameToWorkCancel),
              ),
            ),
            const SizedBox(height: 6),
            Text(s.cameToWorkHelp, style: type.small()),
          ],
        ],
      ),
    );
  }
}

/// The approval steps in order, each with its icon and where it stands: decided (with the day),
/// waiting now, not yet, or not needed any more. The leave and claim detail sheets share it.
class ApprovalSteps extends StatelessWidget {
  const ApprovalSteps({super.key, required this.lines, required this.waiting, this.managerName, this.deciderName});

  final List<StepLine> lines;

  /// Whether the request or claim still waits for a decision.
  final bool waiting;

  /// The direct manager's name, when known, shown beside "Direct manager".
  final String? managerName;

  /// Who decides the manager's step while it waits, when a stand-in covers the manager
  /// ("Stand-in (standing in for Manager)", owner 13 Dec 2026). Decided steps keep [managerName].
  final String? deciderName;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;

    String who(StepLine line) {
      final name = line.current ? (deciderName ?? managerName) : managerName;
      return switch (line.step) {
        'hr' => s.stepHr,
        'company_doctor' => s.stepDoctor,
        _ => name == null ? s.stepDirectManager : '${s.stepDirectManager} · $name',
      };
    }

    (String, PillTone, IconData) status(StepLine line) {
      final decision = line.decision;
      if (decision != null) {
        final day = decision.decidedAt == null ? '' : app.formats.shortDay(decision.decidedAt!);
        return decision.approved
            ? (day.isEmpty ? s.stateApproved : s.approvedOn(day), PillTone.ok, Icons.check_circle)
            : (day.isEmpty ? s.stateDeclined : s.declinedOn(day), PillTone.danger, Icons.cancel);
      }
      if (line.current) return (s.stepWaiting, PillTone.wait, Icons.hourglass_top);
      if (waiting) return (s.stepNotYet, PillTone.neutral, Icons.radio_button_unchecked);
      return (s.stepNotReached, PillTone.neutral, Icons.remove_circle_outline);
    }

    return CardBox(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      child: Column(
        children: [
          for (final (i, line) in lines.indexed) ...[
            if (i > 0) Divider(height: 12, color: Palette.hairline),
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
                          Text('${i + 1}. ${who(line)}', style: type.body()),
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
    );
  }
}
