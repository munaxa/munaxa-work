import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';
import '../widgets/leave_widgets.dart';

/// One leave balance in full (owner ask, 6 Dec 2026: "give me my balance"): what is left now, a bar
/// of what was taken, what waits for approval and what is left, and where the figures come from:
/// brought over from last year, given this year, changed by HR, taken, lapsed and waiting.
/// Munaxa's own layout; the figures are the balance ledger's own (Work leave balances).
Future<void> showBalanceSheet(
  BuildContext context, {
  required LeaveBalance balance,
  required List<LeaveType> types,
  required List<LeaveRequest> requests,
}) => showModalBottomSheet<void>(
  context: context,
  isScrollControlled: true,
  useSafeArea: true,
  backgroundColor: Palette.page,
  shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
  builder: (_) => BalanceDetails(balance: balance, types: types, requests: requests),
);

/// The minutes of this person's requests of [leaveTypeId] that wait for approval: not taken from
/// the balance yet, but they will be if approved.
int waitingMinutes(List<LeaveRequest> requests, String leaveTypeId) => requests
    .where((r) => r.leaveTypeId == leaveTypeId && r.waiting)
    .fold(0, (sum, r) => sum + r.totalMinutes);

class BalanceDetails extends StatelessWidget {
  const BalanceDetails({super.key, required this.balance, required this.types, required this.requests});

  final LeaveBalance balance;
  final List<LeaveType> types;
  final List<LeaveRequest> requests;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;
    final hourly = types.where((t) => t.id == balance.leaveTypeId).firstOrNull?.unit == 'hours';
    String amount(int minutes) => hourly ? app.formats.hours(minutes) : app.formats.days(minutes);
    final waiting = waitingMinutes(requests, balance.leaveTypeId);
    final taken = balance.consumedMinutes;
    final left = balance.availableMinutes;
    final year = balance.leaveYearStart.isEmpty || balance.leaveYearEnd.isEmpty
        ? null
        : app.formats.range(balance.leaveYearStart, balance.leaveYearEnd);
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(20, 12, 20, 28),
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
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Semantics(
                      header: true,
                      child: Text(leaveTypeName(app, types, balance.leaveTypeId), style: type.title()),
                    ),
                    if (year != null) Text(s.leaveYear(year), style: type.small()),
                  ],
                ),
              ),
              IconButton(
                tooltip: s.close,
                onPressed: () => Navigator.of(context).pop(),
                icon: const Icon(Icons.close),
              ),
            ],
          ),
          const SizedBox(height: 14),
          CardBox(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(s.leftNow, style: type.small()),
                const SizedBox(height: 2),
                Text(amount(left), style: type.figure(size: 30, color: Palette.brand)),
                if (waiting > 0) ...[
                  const SizedBox(height: 2),
                  Text(s.leftIfApproved(amount(left - waiting)), style: type.small(color: Palette.waitInk)),
                ],
                const SizedBox(height: 14),
                _UsageBar(taken: taken, waiting: waiting, left: left - waiting),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 14,
                  runSpacing: 6,
                  children: [
                    _Key(color: Palette.brand, label: s.balanceTaken),
                    if (waiting > 0) _Key(color: Palette.waitInk, label: s.balanceWaiting),
                    _Key(color: Palette.brandTint, label: s.balanceLeft, outlined: true),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          CardBox(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
            child: Column(
              children: [
                _Line(label: s.balanceCarriedIn, value: amount(balance.carriedInMinutes)),
                _Line(label: s.balanceGiven, value: amount(balance.givenMinutes)),
                if (balance.adjustedMinutes != 0)
                  _Line(
                    label: s.balanceAdjusted,
                    value: '${balance.adjustedMinutes > 0 ? '+' : '−'}${amount(balance.adjustedMinutes.abs())}',
                  ),
                _Line(label: s.balanceTaken, value: amount(taken)),
                if (balance.expiredMinutes > 0) _Line(label: s.balanceExpired, value: amount(balance.expiredMinutes)),
                _Line(label: s.balanceWaiting, value: amount(waiting)),
                _Line(label: s.leftNow, value: amount(left), strong: true, last: true),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Taken, waiting and left side by side in one bar, in proportion. Nothing given yet: an empty bar.
class _UsageBar extends StatelessWidget {
  const _UsageBar({required this.taken, required this.waiting, required this.left});

  final int taken;
  final int waiting;
  final int left;

  @override
  Widget build(BuildContext context) {
    final parts = [
      (taken, Palette.brand),
      (waiting, Palette.waitInk),
      (left, Palette.brandTint),
    ].where((p) => p.$1 > 0).toList();
    return ClipRRect(
      borderRadius: BorderRadius.circular(6),
      child: Container(
        height: 12,
        decoration: BoxDecoration(color: Palette.brandTint, border: Border.all(color: Palette.border)),
        child: Row(
          children: [
            for (final (minutes, color) in parts)
              Expanded(
                flex: minutes,
                child: ColoredBox(color: color),
              ),
          ],
        ),
      ),
    );
  }
}

class _Key extends StatelessWidget {
  const _Key({required this.color, required this.label, this.outlined = false});

  final Color color;
  final String label;
  final bool outlined;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 10,
          height: 10,
          decoration: BoxDecoration(
            color: color,
            shape: BoxShape.circle,
            border: outlined ? Border.all(color: Palette.border) : null,
          ),
        ),
        const SizedBox(width: 6),
        Text(label, style: app.type.tiny()),
      ],
    );
  }
}

class _Line extends StatelessWidget {
  const _Line({required this.label, required this.value, this.strong = false, this.last = false});

  final String label;
  final String value;
  final bool strong;
  final bool last;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 11),
      decoration: BoxDecoration(
        border: last ? null : const Border(bottom: BorderSide(color: Palette.hairline)),
      ),
      child: Row(
        children: [
          Expanded(child: Text(label, style: strong ? app.type.strong() : app.type.body())),
          Text(value, style: strong ? app.type.strong(color: Palette.brand) : app.type.strong()),
        ],
      ),
    );
  }
}
