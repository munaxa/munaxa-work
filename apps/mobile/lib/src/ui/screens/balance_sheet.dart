import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';
import '../widgets/leave_widgets.dart';

/// One leave balance in full (owner ask, 6 Dec 2026: "give me my balance"): what is left now, a bar
/// of what was taken, what waits for approval and what is left, and where the figures come from:
/// brought over from last year (when any), given this year (with HR's changes), taken, lapsed and waiting.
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

/// Today, for the month reached in "Up to end of year"; tests set another day.
@visibleForTesting
DateTime Function() balanceToday = DateTime.now;

/// The minutes of this person's requests of [leaveTypeId] that wait for approval: not taken from
/// the balance yet, but they will be if approved.
int waitingMinutes(List<LeaveRequest> requests, String leaveTypeId) =>
    requests.where((r) => r.leaveTypeId == leaveTypeId && r.waiting).fold(0, (sum, r) => sum + r.totalMinutes);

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
    String amountExact(int minutes) => app.formats.daysExact(minutes);
    final waiting = waitingMinutes(requests, balance.leaveTypeId);
    final earned = hourly ? null : earnedSoFar(balance, balanceToday());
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
              IconButton(tooltip: s.close, onPressed: () => Navigator.of(context).pop(), icon: const Icon(Icons.close)),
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
                    _Key(color: _leftInk, label: s.balanceLeft),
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
                // Only when something was brought over: sick leave and other types that never carry
                // days over have no such line (owner, 17 Dec 2026).
                if (balance.carriedInMinutes != 0)
                  _Line(label: s.balanceCarriedIn, value: amount(balance.carriedInMinutes)),
                // HR's changes count in what was given, not as a line of their own (owner, 17 Dec 2026),
                // so the lines still add up to what is left.
                _Line(label: s.balanceGiven, value: amount(balance.givenMinutes + balance.adjustedMinutes)),
                // This year's days come a month at a time (owner, 16 Dec 2026): what has come so far,
                // 1.75 days in the first month of 21 a year, 3.5 in the second, up to the year's days.
                if (earned != null)
                  _Line(
                    key: const Key('up-to-year-end'),
                    label: s.upToYearEnd,
                    detail: s.upToYearEndHelp(amountExact(earned.perMonth), amount(earned.year)),
                    value: amountExact(earned.soFar),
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

/// The left part of the bar: clearly darker than the empty bar behind it, so a bar with nothing
/// taken yet reads as full, not empty (owner, 17 Dec 2026).
Color get _leftInk => Palette.brand.withValues(alpha: 0.28);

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
      (left, _leftInk),
    ].where((p) => p.$1 > 0).toList();
    return ClipRRect(
      borderRadius: BorderRadius.circular(6),
      child: Container(
        height: 12,
        decoration: BoxDecoration(
          color: Palette.card,
          border: Border.all(color: Palette.border),
        ),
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
  const _Line({super.key, required this.label, required this.value, this.detail, this.strong = false, this.last = false});

  final String label;
  final String? detail;
  final String value;
  final bool strong;
  final bool last;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 11),
      decoration: BoxDecoration(
        border: last ? null : Border(bottom: BorderSide(color: Palette.hairline)),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(label, style: strong ? app.type.strong() : app.type.body()),
                if (detail != null) Text(detail!, style: app.type.tiny()),
              ],
            ),
          ),
          const SizedBox(width: 12),
          Text(value, style: strong ? app.type.strong(color: Palette.brandText) : app.type.strong()),
        ],
      ),
    );
  }
}


/// The year's days earned by this month, for a balance earned a twelfth a month: so far, one
/// month's share and the whole year. Null where the days are not earned month by month.
({int soFar, int perMonth, int year})? earnedSoFar(LeaveBalance balance, DateTime today) {
  final months = balance.earnedByMonth;
  if (months.isEmpty) return null;
  final now = '${today.year.toString().padLeft(4, '0')}-${today.month.toString().padLeft(2, '0')}';
  final reached = months.where((m) => m.month.compareTo(now) <= 0);
  return (soFar: reached.isEmpty ? 0 : reached.last.minutes, perMonth: months.first.minutes, year: months.last.minutes);
}
