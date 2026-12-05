import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';
import '../widgets/leave_widgets.dart';
import 'leave_detail_sheet.dart';

/// An overtime claim or a reimbursement, opened like a leave request (owner ask, 5 Dec 2026):
/// what was claimed, who approves it in order and where each step stands, the approver's note,
/// and "Take it back" while it waits. Returns `true` when the employee asks to take it back.
///
/// On My team the manager opens a direct report's claim the same way, without the take-back
/// button: [employeeName] names whose claim it is.
Future<bool?> showClaimDetailSheet(
  BuildContext context, {
  required Claim claim,
  EmploymentSummary? manager,
  String? employeeName,
  bool own = true,
}) => showModalBottomSheet<bool>(
  context: context,
  isScrollControlled: true,
  useSafeArea: true,
  backgroundColor: Palette.page,
  shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
  builder: (_) => ClaimDetail(claim: claim, manager: manager, employeeName: employeeName, own: own),
);

class ClaimDetail extends StatelessWidget {
  const ClaimDetail({super.key, required this.claim, this.manager, this.employeeName, this.own = true});

  final Claim claim;
  final EmploymentSummary? manager;
  final String? employeeName;
  final bool own;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;
    final name = claimName(app, claim);
    final comment = claim.comment;
    final project = claim.project;
    final note = claim.note;
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SideBySide(
            main: Text(name, style: type.heading()),
            trailing: claimStatePill(app, claim),
          ),
          if (employeeName != null && employeeName!.isNotEmpty) ...[
            const SizedBox(height: 2),
            Text(employeeName!, style: type.strong()),
          ],
          const SizedBox(height: 4),
          Text(
            [app.formats.shortDate(claim.workDate), claimAmountText(app, claim)].where((t) => t.isNotEmpty).join(' · '),
            style: type.small(),
          ),
          if (project != null || note != null || claim.hasDocument) ...[
            const SizedBox(height: 12),
            CardBox(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (project != null) Text('${s.projectLabel}: $project', style: type.body()),
                  if (note != null) Text(note, style: type.body()),
                  if (claim.hasDocument)
                    Padding(
                      padding: const EdgeInsets.only(top: 4),
                      child: Row(
                        children: [
                          const Icon(Icons.attach_file, size: 18, color: Palette.muted),
                          const SizedBox(width: 6),
                          Text(s.documentAttached, style: type.small()),
                        ],
                      ),
                    ),
                ],
              ),
            ),
          ],
          SectionTitle(s.approvals),
          ApprovalSteps(
            lines: claimStepLines(claim),
            waiting: claim.waiting,
            managerName: own ? manager?.name.inLanguage(app.language) : null,
          ),
          if (comment != null) ...[SectionTitle(s.approverNote), CardBox(child: Text(comment, style: type.body()))],
          if (claim.approved) ...[const SizedBox(height: 12), Note(s.claimNotPaid)],
          if (own && claim.canWithdraw) ...[
            const SizedBox(height: 20),
            OutlinedButton.icon(
              onPressed: () => Navigator.pop(context, true),
              style: OutlinedButton.styleFrom(foregroundColor: Palette.danger),
              icon: const Icon(Icons.close),
              label: Text(s.withdrawClaim),
            ),
          ],
        ],
      ),
    );
  }
}
