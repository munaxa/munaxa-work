import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../api/models.dart';
import '../../api/work_api.dart';
import '../../app/app_state.dart';
import '../../app/waiting.dart';
import '../../l10n/formats.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';
import '../widgets/document_viewer.dart';
import '../widgets/leave_widgets.dart';
import 'claim_detail_sheet.dart';

class TeamData {
  const TeamData(this.members, this.types, this.requests, [this.claims = const []]);
  final List<EmploymentSummary> members;
  final List<LeaveType> types;
  final List<LeaveRequest> requests;

  /// My direct reports' overtime and reimbursement claims (Work ADR-0087).
  final List<Claim> claims;

  static Future<ApiResult<TeamData>> load(AppState app) async {
    final members = app.api.get('/my-team/leave/members', (json) {
      final items = json is Map<String, Object?> ? json['items'] : null;
      return items is List ? items.map(EmploymentSummary.from).toList() : <EmploymentSummary>[];
    });
    final types = app.api.get('/my-team/leave/types', LeaveType.list);
    final requests = app.api.get('/my-team/leave/requests', LeaveRequest.list, query: {'size': '50'});
    final claims = app.api.get('/my-team/leave/claims', Claim.list, query: {'state': 'pending_approval'});
    final m = await members;
    if (m is! ApiOk<List<EmploymentSummary>>) return failureAs(m);
    final r = await requests;
    if (r is! ApiOk<List<LeaveRequest>>) return failureAs(r);
    final t = await types;
    final c = await claims;
    final data = TeamData(
      m.value,
      t is ApiOk<List<LeaveType>> ? t.value : const [],
      r.value,
      // A company without claims, or an older server, still shows the leave to approve.
      c is ApiOk<List<Claim>> ? c.value : const [],
    );
    // The Team tab's number, the bell and the app icon follow every fresh read of this list.
    app.setWaiting(data.waitingItems(app));
    return ApiOk(data);
  }

  /// Leave waiting on the manager's own step, soonest first. A request moved on to HR or the
  /// company doctor is no longer the manager's to answer.
  List<LeaveRequest> get waitingRequests =>
      requests.where((r) => r.waiting && r.managersTurn).toList()..sort((a, b) => a.fromDate.compareTo(b.fromDate));

  /// Claims on the manager's own step only: one already with HR is not theirs to answer.
  List<Claim> get waitingClaims =>
      claims.where((c) => c.managersTurn).toList()..sort((a, b) => a.workDate.compareTo(b.workDate));

  String requestDetail(AppState app, LeaveRequest request) => [
    leaveTypeName(app, types, request.leaveTypeId),
    app.formats.range(request.fromDate, request.toDate),
    if (request.totalMinutes > 0) app.formats.leaveLength(request.totalMinutes, hourly: request.hourly),
  ].join(' · ');

  String claimDetail(AppState app, Claim claim) => [
    claimName(app, claim),
    app.formats.shortDate(claim.workDate),
    claimAmountText(app, claim),
  ].where((t) => t.isNotEmpty).join(' · ');

  /// Everything waiting for this manager, as the bell lists it.
  List<WaitingItem> waitingItems(AppState app) => [
    for (final request in waitingRequests)
      WaitingItem(
        id: 'leave:${request.id}',
        name: nameOf(app, request.employmentId),
        detail: requestDetail(app, request),
      ),
    for (final claim in waitingClaims)
      WaitingItem(id: 'claim:${claim.id}', name: nameOf(app, claim.employmentId), detail: claimDetail(app, claim)),
  ];

  String nameOf(AppState app, String employmentId) {
    final member = members.where((m) => m.employmentId == employmentId).firstOrNull;
    return member?.name.inLanguage(app.language) ?? member?.number ?? '';
  }
}

/// My team: leave, overtime and reimbursements waiting for my answer first, then who is off soon.
class TeamScreen extends StatelessWidget {
  const TeamScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    return Loader<TeamData>(
      cacheKey: 'team',
      load: () => TeamData.load(app),
      builder: (context, result, reload) => PlainPage(
        title: app.s.myTeam,
        subtitle: result is ApiOk<TeamData> ? app.s.teamSize(result.value.members.length) : null,
        onRefresh: reload,
        children: switch (result) {
          null => [const Skeleton()],
          ApiOk(:final value) => _content(app, value, reload),
          ApiNotAllowed() => [StatusPanel(message: app.s.notAManager, icon: Icons.groups_outlined)],
          _ => [StatusPanel(message: problemText(app, result), onRetry: reload)],
        },
      ),
    );
  }

  List<Widget> _content(AppState app, TeamData data, Future<void> Function() reload) {
    final s = app.s;
    final waiting = data.waitingRequests;
    final claims = data.waitingClaims;
    final count = waiting.length + claims.length;
    final today = Formats.civil(DateTime.now());
    final coming = data.requests.where((r) => r.approved && r.toDate.compareTo(today) >= 0).toList()
      ..sort((a, b) => a.fromDate.compareTo(b.fromDate));
    return [
      SectionTitle(s.waitingForYouTitle(count)),
      if (count == 0)
        StatusPanel(message: s.nothingToApprove, icon: Icons.check_circle_outline)
      else ...[
        for (final request in waiting)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: _ApprovalCard(
              name: data.nameOf(app, request.employmentId),
              detail: data.requestDetail(app, request),
              decisionPath: '/my-team/leave/requests/${request.id}/decision',
              version: request.version,
              onDone: reload,
              documents: request.hasDocument
                  ? DocumentsButton(
                      files: () => app.api.get(
                        '/my-team/leave/requests/${Uri.encodeComponent(request.id)}/documents',
                        AttachedFile.list,
                      ),
                      filePath: '/my-team/leave/requests/${Uri.encodeComponent(request.id)}/document',
                    )
                  : null,
            ),
          ),
        for (final claim in claims)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: _ApprovalCard(
              name: data.nameOf(app, claim.employmentId),
              detail: data.claimDetail(app, claim),
              decisionPath: '/my-team/leave/claims/${claim.id}/decision',
              version: claim.version,
              onDone: reload,
              documents: claim.hasDocument
                  ? DocumentsButton(
                      files: () async => ApiOk(claim.documents),
                      filePath: '/my-team/leave/claims/${Uri.encodeComponent(claim.id)}/document',
                    )
                  : null,
              // Tapping it opens the claim like a leave request: what, the note, the steps.
              onOpen: (context) => showClaimDetailSheet(
                context,
                claim: claim,
                employeeName: data.nameOf(app, claim.employmentId),
                own: false,
              ),
            ),
          ),
      ],
      if (coming.isNotEmpty) ...[
        SectionTitle(s.offLater),
        CardBox(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
          child: Column(
            children: [
              for (final (i, r) in coming.take(10).indexed) ...[
                if (i > 0) Divider(height: 1, color: Palette.hairline),
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 10),
                  // Who, which leave (owner ask 7 Dec 2026) and when.
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(data.nameOf(app, r.employmentId), style: app.type.body()),
                            Text(leaveTypeName(app, data.types, r.leaveTypeId), style: app.type.small()),
                          ],
                        ),
                      ),
                      Text(app.formats.range(r.fromDate, r.toDate), style: app.type.small()),
                    ],
                  ),
                ),
              ],
            ],
          ),
        ),
      ],
    ];
  }
}

/// One leave request or claim waiting for my answer: who, what, and Decline or Approve.
class _ApprovalCard extends StatefulWidget {
  const _ApprovalCard({
    required this.name,
    required this.detail,
    required this.decisionPath,
    required this.version,
    required this.onDone,
    this.onOpen,
    this.documents,
  });

  final String name;
  final String detail;

  /// Where the decision goes: the team door for leave or for claims, on the manager's step.
  final String decisionPath;
  final int version;
  final Future<void> Function() onDone;

  /// What tapping the card shows, when there is more to read.
  final Future<void> Function(BuildContext context)? onOpen;

  /// The attached files, when there are any (owner, 8 Dec 2026).
  final Widget? documents;

  @override
  State<_ApprovalCard> createState() => _ApprovalCardState();
}

class _ApprovalCardState extends State<_ApprovalCard> {
  bool _busy = false;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;
    final name = widget.name;
    final detail = widget.detail;
    final open = widget.onOpen;
    final who = Row(
      children: [
        Initials(name),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(name, style: type.strong()),
              Text(detail, style: type.small()),
            ],
          ),
        ),
      ],
    );
    return CardBox(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (open == null)
            who
          else
            InkWell(
              onTap: () => open(context),
              borderRadius: BorderRadius.circular(8),
              child: Row(
                children: [
                  Expanded(child: who),
                  Icon(Icons.chevron_right, color: Palette.muted),
                ],
              ),
            ),
          ?widget.documents,
          const SizedBox(height: 14),
          Row(
            children: [
              Expanded(
                child: OnlineOnly(
                  child: OutlinedButton(onPressed: _busy ? null : () => _decline(app), child: Text(s.decline)),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: OnlineOnly(
                  child: FilledButton(
                    onPressed: _busy ? null : () => _decide(app, 'approved'),
                    style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(48), textStyle: type.strong()),
                    child: Text(s.approve),
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Future<void> _decline(AppState app) async {
    final reason = TextEditingController();
    final yes = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(app.s.declineQuestion, style: app.type.heading()),
        content: TextField(
          controller: reason,
          maxLength: 500,
          decoration: InputDecoration(labelText: app.s.reasonOptional, counterText: ''),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(app.s.cancel)),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            style: TextButton.styleFrom(foregroundColor: Palette.danger),
            child: Text(app.s.decline),
          ),
        ],
      ),
    );
    final comment = reason.text.trim();
    reason.dispose();
    if (yes == true) await _decide(app, 'rejected', comment: comment);
  }

  Future<void> _decide(AppState app, String decision, {String comment = ''}) async {
    setState(() => _busy = true);
    final result = await app.api.post(widget.decisionPath, {
      'decision': decision,
      'expectedVersion': widget.version,
      if (comment.isNotEmpty) 'comment': comment,
    }, (json) => json);
    if (!mounted) return;
    if (result is ApiOk) HapticFeedback.lightImpact();
    setState(() => _busy = false);
    showToast(
      context,
      result is ApiOk ? (decision == 'approved' ? app.s.approvedDone : app.s.declinedDone) : problemText(app, result),
    );
    await widget.onDone();
  }
}
