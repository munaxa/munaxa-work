import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../api/work_api.dart';
import '../../app/app_state.dart';
import '../../l10n/formats.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';

/// My attendance, a week at a time: what the clock recorded each day, read only.
class AttendanceScreen extends StatefulWidget {
  const AttendanceScreen({super.key});

  @override
  State<AttendanceScreen> createState() => _AttendanceScreenState();
}

class _AttendanceScreenState extends State<AttendanceScreen> {
  /// 0 is the week ending today, 1 the week before, and so on.
  int _weeksBack = 0;
  String? _today;
  ApiResult<MyAttendance>? _result;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final app = AppScope.read(context);
    final query = <String, String>{};
    final today = _today == null ? null : Formats.civilDateOf(_today!);
    if (today != null && _weeksBack > 0) {
      final to = today.subtract(Duration(days: 7 * _weeksBack));
      query['to'] = Formats.civil(to);
      query['from'] = Formats.civil(to.subtract(const Duration(days: 6)));
    }
    setState(() => _result = null);
    final result = await app.api.get('/me/attendance', MyAttendance.from, query: query);
    if (!mounted) return;
    if (result is ApiOk<MyAttendance>) _today ??= result.value.today;
    if (result is ApiSignedOut) return app.signOut();
    setState(() => _result = result);
  }

  void _move(int delta) {
    _weeksBack = (_weeksBack + delta).clamp(0, 12);
    _load();
  }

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
          children: switch (result) {
            null => [const Skeleton()],
            ApiOk(:final value) when !value.linked => [StatusPanel(message: s.notLinked)],
            ApiOk(:final value) => _week(app, value),
            _ => [StatusPanel(message: problemText(app, result), onRetry: _load)],
          },
        ),
      ),
    );
  }

  List<Widget> _week(AppState app, MyAttendance data) {
    final s = app.s;
    final type = app.type;
    final f = app.formats;
    final today = Formats.civilDateOf(data.today) ?? DateTime.now();
    final end = today.subtract(Duration(days: 7 * _weeksBack));
    final dates = [for (var i = 6; i >= 0; i--) end.subtract(Duration(days: i))];
    final byDate = {for (final d in data.days) d.date: d};
    final worked = data.days.fold<int>(0, (sum, d) => sum + d.workedMinutes);
    final late = data.days.where(_isLate).length;
    final missing = data.days.where((d) => _isMissing(d, data.today)).length;
    return [
      CardBox(
        child: Row(
          children: [
            Expanded(
              child: _Figure(label: s.thisWeek, value: f.duration(worked)),
            ),
            Expanded(
              child: _Figure(label: s.late, value: '$late'),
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
            tooltip: s.previousWeek,
            onPressed: _weeksBack >= 12 ? null : () => _move(1),
            icon: const Icon(Icons.chevron_left),
          ),
          Expanded(
            child: Text(
              f.range(Formats.civil(dates.first), Formats.civil(dates.last)),
              style: type.strong(),
              textAlign: TextAlign.center,
            ),
          ),
          IconButton(
            tooltip: s.nextWeek,
            onPressed: _weeksBack == 0 ? null : () => _move(-1),
            icon: const Icon(Icons.chevron_right),
          ),
        ],
      ),
      const SizedBox(height: 4),
      CardBox(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
        child: Column(
          children: [
            for (final (i, date) in dates.indexed) ...[
              if (i > 0) const Divider(height: 1, color: Palette.hairline),
              _DayRow(
                date: date,
                day: byDate[Formats.civil(date)],
                today: data.today,
                now: DateTime.now(),
                punchesToday: data,
              ),
            ],
          ],
        ),
      ),
      Note(s.attendanceHelp),
    ];
  }
}

bool _isLate(AttendanceDay d) {
  final start = d.expectedStart;
  final first = d.firstIn;
  return !d.restDay && start != null && first != null && first.isAfter(start.add(const Duration(minutes: 1)));
}

bool _isMissing(AttendanceDay d, String today) =>
    d.date.compareTo(today) < 0 && !d.restDay && (d.firstIn == null) != (d.lastOut == null);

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
  const _DayRow({
    required this.date,
    required this.day,
    required this.today,
    required this.now,
    required this.punchesToday,
  });

  final DateTime date;
  final AttendanceDay? day;
  final String today;
  final DateTime now;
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
    final (String detail, Pill pill) = switch (d) {
      _ when future => (
        d?.expectedStart != null && d?.expectedEnd != null
            ? s.shiftTimes(f.time(d!.expectedStart!), f.time(d.expectedEnd!))
            : '',
        Pill(s.dayComing, tone: PillTone.info),
      ),
      null => (s.noTimes, Pill(isToday ? s.notClockedIn : s.noTimes)),
      _ when d.onLeave => ('', Pill(s.dayLeave, tone: PillTone.info)),
      _ when d.dayKind == 'holiday' => ('', Pill(s.dayHoliday)),
      _ when d.restDay && d.firstIn == null => ('', Pill(s.dayRest)),
      _ when isToday && punchesToday.inSince != null => (
        '${f.time(punchesToday.inSince!)} – … · ${f.duration(punchesToday.workedTodayMinutes(now))}',
        Pill(s.dayWorking, tone: PillTone.ok),
      ),
      _ when d.firstIn == null && !isToday => (s.noTimes, Pill(s.dayAbsent, tone: PillTone.danger)),
      _ when d.firstIn == null => (s.noTimes, Pill(s.notClockedIn)),
      _ => (
        '${f.time(d.firstIn!)} – ${d.lastOut == null ? '…' : f.time(d.lastOut!)} · ${f.duration(d.workedMinutes)}',
        _isLate(d)
            ? Pill(s.late, tone: PillTone.wait)
            : (_isMissing(d, today)
                  ? Pill(s.missingTimes, tone: PillTone.wait)
                  : Pill(s.dayOnTime, tone: PillTone.ok)),
      ),
    };
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 10),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(f.dayLabel(civil), style: isToday ? type.strong() : type.body()),
                if (detail.isNotEmpty) Text(detail, style: type.small(), textDirection: TextDirection.ltr),
              ],
            ),
          ),
          const SizedBox(width: 8),
          pill,
        ],
      ),
    );
  }
}
