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
          // The year's days, month by month, up to what is left at the end of the year (owner,
          // 16 Dec 2026: "the total will not be added at once, each month will add its balance").
          if (balance.earnedByMonth.isNotEmpty && !hourly) ...[
            const SizedBox(height: 12),
            MonthByMonth(balance: balance),
          ],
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
        decoration: BoxDecoration(
          color: Palette.brandTint,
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
        border: last ? null : Border(bottom: BorderSide(color: Palette.hairline)),
      ),
      child: Row(
        children: [
          Expanded(child: Text(label, style: strong ? app.type.strong() : app.type.body())),
          Text(value, style: strong ? app.type.strong(color: Palette.brandText) : app.type.strong()),
        ],
      ),
    );
  }
}

/// Each month of the year with what it adds and the running total, this month marked, the months
/// to come lighter; above them what will be left at the end of the year.
class MonthByMonth extends StatelessWidget {
  const MonthByMonth({super.key, required this.balance, this.today});

  final LeaveBalance balance;

  /// For tests; else today on this phone.
  final DateTime? today;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final f = app.formats;
    final type = app.type;
    final now = today ?? DateTime.now();
    final thisMonth = '${now.year.toString().padLeft(4, '0')}-${now.month.toString().padLeft(2, '0')}';
    final months = balance.earnedByMonth;
    final soFar = months.lastWhere((m) => m.month.compareTo(thisMonth) <= 0, orElse: () => (month: '', minutes: 0));
    final end = balance.leaveYearEnd.isEmpty ? null : f.dayMonth(balance.leaveYearEnd);
    return CardBox(
      key: const Key('month-by-month'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(header: true, child: Text(s.earnedMonthByMonth, style: type.heading())),
          const SizedBox(height: 10),
          // What is left at the end of the year when nothing more is taken.
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            decoration: BoxDecoration(color: Palette.brandTint, borderRadius: BorderRadius.circular(14)),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(end == null ? s.leftNow : s.atYearEnd(end), style: type.strong()),
                      Text(s.atYearEndHelp, style: type.tiny()),
                    ],
                  ),
                ),
                Text(f.days(balance.atYearEndMinutes), style: type.figure(size: 22, color: Palette.brandText)),
              ],
            ),
          ),
          const SizedBox(height: 8),
          Text(s.earnedSoFar(f.daysExact(soFar.minutes)), style: type.small()),
          const SizedBox(height: 6),
          for (final (i, m) in months.indexed)
            _MonthRow(
              month: f.shortMonth(m.month),
              adds: '+${f.daysExact(m.minutes - (i == 0 ? 0 : months[i - 1].minutes))}',
              total: f.daysExact(m.minutes),
              state: m.month == thisMonth
                  ? _MonthState.now
                  : (m.month.compareTo(thisMonth) < 0 ? _MonthState.past : _MonthState.coming),
              label: s.earnedThisMonth,
              last: i == months.length - 1,
            ),
        ],
      ),
    );
  }
}

enum _MonthState { past, now, coming }

class _MonthRow extends StatelessWidget {
  const _MonthRow({
    required this.month,
    required this.adds,
    required this.total,
    required this.state,
    required this.label,
    required this.last,
  });

  final String month;
  final String adds;
  final String total;
  final _MonthState state;
  final String label;
  final bool last;

  @override
  Widget build(BuildContext context) {
    final type = AppScope.of(context).type;
    final coming = state == _MonthState.coming;
    final ink = coming ? Palette.muted : Palette.ink;
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 8),
      decoration: BoxDecoration(
        border: last ? null : Border(bottom: BorderSide(color: Palette.hairline)),
      ),
      child: Row(
        children: [
          // A filled dot for an earned month, a ring for one to come.
          Container(
            width: 10,
            height: 10,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: coming ? null : Palette.brand,
              border: coming ? Border.all(color: Palette.border, width: 1.5) : null,
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Wrap(
              spacing: 8,
              runSpacing: 4,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Text(month, style: state == _MonthState.now ? type.strong() : type.body(color: ink)),
                if (state == _MonthState.now)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                    decoration: BoxDecoration(color: Palette.brand, borderRadius: BorderRadius.circular(10)),
                    child: Text(label, style: type.tiny(color: Palette.onBand, weight: FontWeight.w700)),
                  ),
              ],
            ),
          ),
          Text(adds, style: type.small(color: coming ? Palette.muted : Palette.okInk)),
          const SizedBox(width: 12),
          ConstrainedBox(
            constraints: const BoxConstraints(minWidth: 84),
            child: Text(
              total,
              textAlign: TextAlign.end,
              maxLines: 1,
              softWrap: false,
              style: state == _MonthState.now ? type.strong(color: Palette.brandText) : type.body(color: ink),
            ),
          ),
        ],
      ),
    );
  }
}
