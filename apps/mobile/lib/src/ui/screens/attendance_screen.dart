import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../api/work_api.dart';
import '../../app/app_state.dart';
import '../../l10n/formats.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';
import '../widgets/range_calendar.dart';

/// The periods to choose from (owner, 16 Dec 2026: "the user should be able to select a period to
/// display, not only each week alone").
enum AttendancePeriod { week, month, lastMonth, dates }

/// My attendance for a period I choose: the last 7 days, this month, last month or my own dates.
/// What the clock recorded each day, read only.
class AttendanceScreen extends StatefulWidget {
  const AttendanceScreen({super.key});

  /// The longest period of my own dates, and how far back they may start.
  static const maxDays = 92;
  static const backDays = 366;

  @override
  State<AttendanceScreen> createState() => _AttendanceScreenState();
}

class _AttendanceScreenState extends State<AttendanceScreen> {
  AttendancePeriod _period = AttendancePeriod.week;

  /// The days on screen, first and last. Unknown until the server says what today is.
  DateTime? _from;
  DateTime? _to;
  DateTime? _today;
  ApiResult<MyAttendance>? _result;

  /// The server gives at most 31 days in one read.
  static const _perRead = 31;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final app = AppScope.read(context);
    setState(() => _result = null);
    final from = _from;
    final to = _to;
    if (from == null || to == null) {
      // First the last 7 days, which also says what today is.
      final result = await app.api.get('/me/attendance', MyAttendance.from);
      if (!mounted) return;
      if (result is ApiSignedOut) return app.signOut();
      if (result is ApiOk<MyAttendance>) {
        final today = Formats.civilDateOf(result.value.today) ?? DateTime.now();
        _today = today;
        _to = today;
        _from = today.subtract(const Duration(days: 6));
      }
      setState(() => _result = result);
      return;
    }
    // A period longer than one read is read in parts, newest first, and put together.
    final reads = <Future<ApiResult<MyAttendance>>>[];
    for (var end = to; !end.isBefore(from); end = end.subtract(const Duration(days: _perRead))) {
      final start = end.subtract(const Duration(days: _perRead - 1));
      reads.add(
        app.api.get(
          '/me/attendance',
          MyAttendance.from,
          query: {'from': Formats.civil(start.isBefore(from) ? from : start), 'to': Formats.civil(end)},
        ),
      );
    }
    final results = await Future.wait(reads);
    if (!mounted) return;
    final failed = results.where((r) => r is! ApiOk<MyAttendance>).firstOrNull;
    if (failed is ApiSignedOut) return app.signOut();
    if (failed != null) return setState(() => _result = failed);
    final parts = [for (final r in results) (r as ApiOk<MyAttendance>).value];
    setState(() => _result = ApiOk(parts.first.withDays([for (final part in parts) ...part.days])));
  }

  /// Picks a period. My own dates open the calendar.
  Future<void> _choose(AttendancePeriod period) async {
    final today = _today;
    if (today == null) return;
    switch (period) {
      case AttendancePeriod.week:
        _from = today.subtract(const Duration(days: 6));
        _to = today;
      case AttendancePeriod.month:
        _from = DateTime(today.year, today.month);
        _to = today;
      case AttendancePeriod.lastMonth:
        _from = DateTime(today.year, today.month - 1);
        _to = DateTime(today.year, today.month, 0);
      case AttendancePeriod.dates:
        final s = AppScope.read(context).s;
        final picked = await showRangeCalendar(
          context,
          firstDate: today.subtract(const Duration(days: AttendanceScreen.backDays)),
          lastDate: today,
          labels: calendarLabels(s),
          initial: _from == null || _to == null ? null : DateTimeRange(start: _from!, end: _to!),
        );
        if (picked == null || !mounted) return;
        if (picked.end.difference(picked.start).inDays >= AttendanceScreen.maxDays) {
          showToast(context, s.periodTooLong(AttendanceScreen.maxDays));
          return;
        }
        _from = picked.start;
        _to = picked.end;
    }
    _period = period;
    await _load();
  }

  /// The same period one step back (-1) or on (1): a week, a month, or as many days as my own dates.
  void _step(int direction) {
    final from = _from;
    final to = _to;
    final today = _today;
    if (from == null || to == null || today == null) return;
    switch (_period) {
      case AttendancePeriod.month || AttendancePeriod.lastMonth:
        final start = DateTime(from.year, from.month + direction);
        final end = DateTime(start.year, start.month + 1, 0);
        _from = start;
        _to = end.isAfter(today) ? today : end;
      case AttendancePeriod.week || AttendancePeriod.dates:
        final days = to.difference(from).inDays + 1;
        _from = from.add(Duration(days: days * direction));
        _to = to.add(Duration(days: days * direction));
        if (_to!.isAfter(today)) {
          _to = today;
          _from = today.subtract(Duration(days: days - 1));
        }
    }
    _load();
  }

  bool get _atToday => _to != null && _today != null && !_to!.isBefore(_today!);

  bool get _atOldest =>
      _from == null ||
      _today == null ||
      !_from!.isAfter(_today!.subtract(const Duration(days: AttendanceScreen.backDays)));

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final result = _result;
    return Scaffold(
      appBar: AppBar(
        backgroundColor: Palette.page,
        surfaceTintColor: Palette.page,
        title: Text(s.myAttendance, style: app.type.heading()),
      ),
      body: RefreshIndicator(
        color: Palette.brand,
        onRefresh: _load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
          children: [
            if (_today != null) _periods(app),
            ...switch (result) {
              null => [const Skeleton()],
              ApiOk(:final value) when !value.linked => [StatusPanel(message: s.notLinked)],
              ApiOk(:final value) => _days(app, value),
              _ => [StatusPanel(message: problemText(app, result), onRetry: _load)],
            },
          ],
        ),
      ),
    );
  }

  /// The choice of period, as chips in one row that scrolls sideways when the text is large.
  Widget _periods(AppState app) {
    final s = app.s;
    String label(AttendancePeriod p) => switch (p) {
      AttendancePeriod.week => s.periodLast7Days,
      AttendancePeriod.month => s.periodThisMonth,
      AttendancePeriod.lastMonth => s.periodLastMonth,
      AttendancePeriod.dates => s.periodPickDates,
    };
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      // The chips wrap onto a second line when the text is large.
      child: Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          for (final p in AttendancePeriod.values)
            ChoiceChip(
              key: Key('period-${p.name}'),
              selected: _period == p,
              showCheckmark: false,
              visualDensity: VisualDensity.compact,
              avatar: p == AttendancePeriod.dates
                  ? Icon(Icons.calendar_month_outlined, size: 18, color: _period == p ? Palette.onBand : Palette.brandText)
                  : null,
              label: Text(label(p)),
              labelStyle: app.type.small(
                color: _period == p ? Palette.onBand : Palette.ink,
                weight: FontWeight.w600,
              ),
              selectedColor: Palette.brand,
              backgroundColor: Palette.card,
              side: BorderSide(color: _period == p ? Palette.brand : Palette.border),
              shape: const StadiumBorder(),
              onSelected: (_) => _choose(p),
            ),
        ],
      ),
    );
  }

  List<Widget> _days(AppState app, MyAttendance data) {
    final s = app.s;
    final type = app.type;
    final f = app.formats;
    final today = Formats.civilDateOf(data.today) ?? DateTime.now();
    final from = _from ?? today.subtract(const Duration(days: 6));
    final to = _to ?? today;
    final count = to.difference(from).inDays + 1;
    // Newest first when the period is long, so today is at the top; a week reads in order.
    final dates = [for (var i = 0; i < count; i++) from.add(Duration(days: i))];
    final ordered = count > 7 ? dates.reversed.toList() : dates;
    final inPeriod = {for (final d in dates) Formats.civil(d)};
    final days = data.days.where((d) => inPeriod.contains(d.date)).toList();
    final byDate = {for (final d in days) d.date: d};
    final worked = days.fold<int>(0, (sum, d) => sum + d.workedMinutes);
    final late = days.where((d) => d.late).length;
    final early = days.where((d) => d.leftEarly).length;
    final missing = days.where((d) => _isMissing(d, data)).length;
    return [
      CardBox(
        child: Row(
          children: [
            Expanded(
              child: _Figure(label: s.periodWorked, value: f.duration(worked)),
            ),
            Expanded(
              child: _Figure(label: s.late, value: '$late'),
            ),
            Expanded(
              child: _Figure(label: s.leftEarly, value: '$early'),
            ),
            Expanded(
              child: _Figure(label: s.missingTimes, value: '$missing'),
            ),
          ],
        ),
      ),
      const SizedBox(height: 12),
      Row(
        children: [
          IconButton(
            key: const Key('period-back'),
            tooltip: s.periodBack,
            onPressed: _atOldest ? null : () => _step(-1),
            icon: const Icon(Icons.chevron_left),
          ),
          Expanded(
            child: Text(
              f.range(Formats.civil(from), Formats.civil(to)),
              style: type.strong(),
              textAlign: TextAlign.center,
            ),
          ),
          IconButton(
            key: const Key('period-on'),
            tooltip: s.periodOn,
            onPressed: _atToday ? null : () => _step(1),
            icon: const Icon(Icons.chevron_right),
          ),
        ],
      ),
      const SizedBox(height: 4),
      CardBox(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
        child: Column(
          children: [
            for (final (i, date) in ordered.indexed) ...[
              if (i > 0) Divider(height: 1, color: Palette.hairline),
              _DayRow(date: date, day: byDate[Formats.civil(date)], today: data.today, punchesToday: data),
            ],
          ],
        ),
      ),
      Note(s.attendanceHelp),
    ];
  }
}

/// A day before today with a punch missing: one side absent, a clock-out not after the clock-in,
/// or a missed punch the server still lists for HR (owner test, 15 Dec 2026: a clock-out then a
/// clock-in never closed has both times but is not a finished day).
bool _isMissing(AttendanceDay d, MyAttendance data) =>
    d.date.compareTo(data.today) < 0 &&
    !d.restDay &&
    ((d.firstIn == null) != (d.lastOut == null) ||
        !_closed(d) && d.firstIn != null ||
        data.missedPunches.any((m) => m.date == d.date));

/// A start with its stop after it: the only day that shows a duration (owner, 15 Dec 2026).
bool _closed(AttendanceDay d) => d.firstIn != null && d.lastOut != null && d.lastOut!.isAfter(d.firstIn!);

class _Figure extends StatelessWidget {
  const _Figure({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final type = AppScope.of(context).type;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: type.tiny()),
        const SizedBox(height: 2),
        Text(value, style: type.figure(size: 18)),
      ],
    );
  }
}

class _DayRow extends StatelessWidget {
  const _DayRow({required this.date, required this.day, required this.today, required this.punchesToday});

  final DateTime date;
  final AttendanceDay? day;
  final String today;
  final MyAttendance punchesToday;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final f = app.formats;
    final type = app.type;
    final civil = Formats.civil(date);
    final isToday = civil == today;
    final future = civil.compareTo(today) > 0;
    final d = day;
    final (String detail, Pill status) = switch (d) {
      _ when future => (
        d?.expectedStart != null && d?.expectedEnd != null
            ? s.shiftTimes(f.time(d!.expectedStart!), f.time(d.expectedEnd!))
            : '',
        Pill(s.dayComing, tone: PillTone.info),
      ),
      null => ('', Pill(isToday ? s.notClockedIn : s.noTimes)),
      _ when d.onLeave => ('', Pill(s.dayLeave, tone: PillTone.info)),
      _ when d.dayKind == 'holiday' => ('', Pill(s.dayHoliday)),
      _ when d.restDay && d.firstIn == null => ('', Pill(s.dayRest)),
      // The day of the stretch still open (today, or yesterday for a shift through midnight): its
      // start only. A duration needs a start and a stop (owner, 15 Dec 2026).
      _ when punchesToday.inSince != null && punchesToday.inSinceDate == civil => (
        '${f.time(punchesToday.inSince!)} – …',
        Pill(s.dayWorking, tone: PillTone.ok),
      ),
      _ when d.firstIn == null && !isToday => (s.noTimes, Pill(s.dayAbsent, tone: PillTone.danger)),
      _ when d.firstIn == null => (s.noTimes, Pill(s.notClockedIn)),
      _ => (
        _closed(d) && !_isMissing(d, punchesToday)
            ? '${f.time(d.firstIn!)} – ${f.time(d.lastOut!)} · ${f.duration(d.workedMinutes)}'
            : '${f.time(d.firstIn!)} – …',
        _isMissing(d, punchesToday) ? Pill(s.missingTimes, tone: PillTone.wait) : Pill(s.dayOnTime, tone: PillTone.ok),
      ),
    };
    // Late and left early, as the server worked them out with HR's grace (owner, 16 Dec 2026).
    final marks = [
      if (d != null && !future && d.late) Pill(s.lateBy(f.duration(d.lateMinutes)), tone: PillTone.wait),
      if (d != null && !future && d.leftEarly)
        Pill(s.leftEarlyBy(f.duration(d.earlyLeaveMinutes)), tone: PillTone.wait),
    ];
    // A worked day that was late or left early shows those marks in place of "Worked".
    final pills = [if (status.label != s.dayOnTime || marks.isEmpty) status, ...marks];
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 10),
      child: SideBySide(
        main: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(f.dayLabel(civil), style: isToday ? type.strong() : type.body()),
            if (detail.isNotEmpty) Text(detail, style: type.small(), textDirection: TextDirection.ltr),
          ],
        ),
        trailing: pills.length == 1
            ? pills.single
            : Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  for (final (i, pill) in pills.indexed) ...[if (i > 0) const SizedBox(height: 4), pill],
                ],
              ),
      ),
    );
  }
}
