import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../app/app_state.dart';
import 'common.dart';

/// A leave type's name in the reader's language, from the list the API gave.
/// Who decides my waiting request on the manager's step: my manager, or while HR's cover lasts
/// "Stand-in (standing in for Manager)" (owner, 13 Dec 2026). `null` when the manager is unknown.
String? deciderName(AppState app, EmploymentSummary? manager) {
  final name = manager?.name.inLanguage(app.language);
  if (name == null) return null;
  final standIn = app.me?.managerStandIn?.name.inLanguage(app.language);
  final mine = app.me?.manager?.employmentId == manager?.employmentId;
  return standIn == null || !mine ? name : app.s.standingInFor(standIn, name);
}

String leaveTypeName(AppState app, List<LeaveType> types, String id) =>
    types.where((t) => t.id == id).firstOrNull?.name.inLanguage(app.language) ?? app.s.leaveTitle;

Pill leaveStatePill(AppState app, LeaveRequest request) {
  final s = app.s;
  if (request.waiting) return Pill(s.stateWaiting, tone: PillTone.wait);
  if (request.approved) return Pill(s.stateApproved, tone: PillTone.ok);
  if (request.declined) return Pill(s.stateDeclined, tone: PillTone.danger);
  if (request.draft) return Pill(s.stateDraft, tone: PillTone.info);
  return Pill(s.stateEnded);
}

/// "Annual leave, 6 to 10 Dec" with its state, and who it waits for.
class RequestRow extends StatelessWidget {
  const RequestRow({super.key, required this.request, required this.types, this.manager, this.onTap});

  final LeaveRequest request;
  final List<LeaveType> types;
  final EmploymentSummary? manager;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final type = app.type;
    final name = leaveTypeName(app, types, request.leaveTypeId);
    final range = app.formats.range(request.fromDate, request.toDate);
    final managerName = deciderName(app, manager);
    final detail = [
      if (request.totalMinutes > 0) app.formats.leaveLength(request.totalMinutes, hourly: request.hourly),
      // Who it waits for now: after the manager approves, the next step is HR (or the doctor).
      if (request.waiting && request.awaiting == 'hr')
        app.s.waitingForHr
      else if (request.waiting && request.awaiting == 'company_doctor')
        app.s.waitingForDoctor
      else if (request.waiting && managerName != null)
        app.s.waitingFor(managerName),
    ].join(' · ');
    final row = SideBySide(
      main: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('$name${app.s.isArabic ? '، ' : ', '}$range', style: type.body()),
          if (detail.isNotEmpty) Text(detail, style: type.small()),
        ],
      ),
      trailing: leaveStatePill(app, request),
    );
    if (onTap == null) return row;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8),
      child: Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: row),
    );
  }
}

Pill claimStatePill(AppState app, Claim claim) {
  final s = app.s;
  if (claim.waiting) return Pill(s.stateWaiting, tone: PillTone.wait);
  if (claim.approved) return Pill(s.stateApproved, tone: PillTone.ok);
  if (claim.declined) return Pill(s.stateDeclined, tone: PillTone.danger);
  return Pill(s.stateEnded);
}

/// A claim's type name in the reader's language, or "Overtime" / "Reimbursement" / "Work from home".
String claimName(AppState app, Claim claim) =>
    claim.typeName.inLanguage(app.language) ??
    switch (claim.kind) {
      'overtime' => app.s.overtime,
      'remote_work' => app.s.workFromHome,
      _ => app.s.reimbursement,
    };

/// "17:00 to 19:30 · 2.5 hours", "12.500 JOD", or "Work from home" for a day at home.
String claimAmountText(AppState app, Claim claim) => switch (claim.kind) {
  'overtime' => '${claim.startTime ?? ''} ${app.s.to} ${claim.endTime ?? ''} · ${app.formats.hours(claim.minutes)}',
  'remote_work' => app.s.workFromHome,
  _ => '${claim.amount ?? ''} ${claim.currency ?? ''}',
}.trim();

/// "Overtime on a working day, 14 Jun" with 17:00 to 19:30, or "12.500 JOD", its state, and who it
/// waits for now, as a leave request shows it.
class ClaimRow extends StatelessWidget {
  const ClaimRow({super.key, required this.claim, this.manager, this.onTap});

  final Claim claim;
  final EmploymentSummary? manager;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final managerName = deciderName(app, manager);
    final detail = [
      claimAmountText(app, claim),
      if (claim.waiting && claim.awaiting == 'hr')
        s.waitingForHr
      else if (claim.waiting && managerName != null)
        s.waitingFor(managerName),
    ].where((t) => t.isNotEmpty).join(' · ');
    final row = SideBySide(
      main: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            '${claimName(app, claim)}${s.isArabic ? '، ' : ', '}${app.formats.shortDate(claim.workDate)}',
            style: app.type.body(),
          ),
          if (detail.isNotEmpty) Text(detail, style: app.type.small()),
        ],
      ),
      trailing: claimStatePill(app, claim),
    );
    if (onTap == null) return row;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8),
      child: Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: row),
    );
  }
}
