import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../app/app_state.dart';
import 'common.dart';

/// A leave type's name in the reader's language, from the list the API gave.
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
    final managerName = manager?.name.inLanguage(app.language);
    final detail = [
      if (request.totalMinutes > 0) app.formats.hours(request.totalMinutes),
      if (request.waiting && managerName != null) app.s.waitingFor(managerName),
    ].join(' · ');
    final row = Row(
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('$name${app.s.isArabic ? '، ' : ', '}$range', style: type.body()),
              if (detail.isNotEmpty) Text(detail, style: type.small()),
            ],
          ),
        ),
        const SizedBox(width: 8),
        leaveStatePill(app, request),
      ],
    );
    if (onTap == null) return row;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8),
      child: Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: row),
    );
  }
}
