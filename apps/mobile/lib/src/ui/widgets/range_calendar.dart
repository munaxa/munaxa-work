import 'package:flutter/material.dart';

import 'package:flutter/cupertino.dart';

import '../../l10n/strings.dart';
import '../../theme/theme.dart';

/// The small pop-up calendar for leave dates (owner, 13 Dec 2026): the same pop-up as the overtime
/// day picker, where the first tap is the first day, the second tap the last day, and the days
/// between are shaded. Tapping the same day twice, or pressing OK after one tap, is one day.
Future<DateTimeRange?> showRangeCalendar(
  BuildContext context, {
  required DateTime firstDate,
  required DateTime lastDate,
  required RangeCalendarLabels labels,
  DateTimeRange? initial,
}) => showDialog<DateTimeRange>(
  context: context,
  builder: (_) =>
      _RangeCalendar(firstDate: _day(firstDate), lastDate: _day(lastDate), labels: labels, initial: initial),
);

/// The same pop-up for one day (overtime, reimbursement, work from home, hourly leave): one tap.
Future<DateTime?> showDayCalendar(
  BuildContext context, {
  required DateTime firstDate,
  required DateTime lastDate,
  required S s,
  DateTime? initial,
}) async {
  final picked = await showDialog<DateTimeRange>(
    context: context,
    builder: (_) => _RangeCalendar(
      firstDate: _day(firstDate),
      lastDate: _day(lastDate),
      labels: calendarLabels(s),
      initial: initial == null ? null : DateTimeRange(start: initial, end: initial),
      single: true,
    ),
  );
  return picked?.start;
}

RangeCalendarLabels calendarLabels(S s) => RangeCalendarLabels(
  firstDay: s.calendarFirstDay,
  lastDay: s.calendarLastDay,
  hint: s.calendarHint,
  days: s.calendarDays,
  oneDay: s.chooseOneDay,
  theseDates: s.chooseTheseDates,
  thisDay: s.chooseThisDay,
  chooseDay: s.calendarChooseDay,
);

/// A time, on a wheel, with the same full-width button at the bottom (owner, 13 Dec 2026).
Future<TimeOfDay?> showTimeWheel(BuildContext context, {required TimeOfDay initial, required S s}) {
  var chosen = initial;
  final now = DateTime.now();
  return showDialog<TimeOfDay>(
    context: context,
    builder: (dialog) => Dialog(
      backgroundColor: Palette.card,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 20, 16, 8),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8),
              child: Text(
                s.chooseTime,
                style: Theme.of(dialog).textTheme.titleLarge?.copyWith(color: Palette.ink, fontWeight: FontWeight.w600),
              ),
            ),
            SizedBox(
              height: 200,
              child: CupertinoTheme(
                data: CupertinoThemeData(
                  textTheme: CupertinoTextThemeData(
                    dateTimePickerTextStyle: TextStyle(color: Palette.ink, fontSize: 22),
                  ),
                ),
                child: CupertinoDatePicker(
                  mode: CupertinoDatePickerMode.time,
                  use24hFormat: MediaQuery.alwaysUse24HourFormatOf(dialog),
                  minuteInterval: 1,
                  initialDateTime: DateTime(now.year, now.month, now.day, initial.hour, initial.minute),
                  onDateTimeChanged: (at) => chosen = TimeOfDay(hour: at.hour, minute: at.minute),
                ),
              ),
            ),
            const SizedBox(height: 12),
            FilledButton(
              style: FilledButton.styleFrom(
                backgroundColor: Palette.brand,
                minimumSize: const Size.fromHeight(48),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              ),
              onPressed: () => Navigator.of(dialog).pop(chosen),
              child: Text(s.chooseThisTime),
            ),
            TextButton(
              onPressed: () => Navigator.of(dialog).pop(),
              child: Text(MaterialLocalizations.of(dialog).cancelButtonLabel),
            ),
          ],
        ),
      ),
    ),
  );
}

/// The words of the calendar, in the reader's language.
class RangeCalendarLabels {
  const RangeCalendarLabels({
    required this.firstDay,
    required this.lastDay,
    required this.hint,
    required this.days,
    required this.oneDay,
    required this.theseDates,
    required this.thisDay,
    required this.chooseDay,
  });

  final String firstDay;
  final String lastDay;
  final String hint;
  final String Function(int count) days;
  final String oneDay;
  final String theseDates;
  final String thisDay;
  final String chooseDay;
}

DateTime _day(DateTime at) => DateTime(at.year, at.month, at.day);

class _RangeCalendar extends StatefulWidget {
  const _RangeCalendar({
    required this.firstDate,
    required this.lastDate,
    required this.labels,
    this.initial,
    this.single = false,
  });

  /// One day only: a tap chooses it.
  final bool single;

  final RangeCalendarLabels labels;
  final DateTime firstDate;
  final DateTime lastDate;
  final DateTimeRange? initial;

  @override
  State<_RangeCalendar> createState() => _RangeCalendarState();
}

class _RangeCalendarState extends State<_RangeCalendar> {
  DateTime? _start;
  DateTime? _end;
  late DateTime _month;

  @override
  void initState() {
    super.initState();
    _start = widget.initial == null ? null : _day(widget.initial!.start);
    _end = widget.initial == null ? null : _day(widget.initial!.end);
    final shown = _start ?? _day(DateTime.now());
    _month = DateTime(shown.year, shown.month);
  }

  /// First tap starts, second tap ends; a tap before the start, or after a full range, starts again.
  void _tap(DateTime day) => setState(() {
    if (widget.single) {
      _start = day;
      _end = day;
    } else if (_start == null || _end != null || day.isBefore(_start!)) {
      _start = day;
      _end = null;
    } else {
      _end = day;
    }
  });

  bool _inRange(DateTime day) => _start != null && _end != null && !day.isBefore(_start!) && !day.isAfter(_end!);

  bool _isEdge(DateTime day) => day == _start || day == _end;

  bool get _canGoBack =>
      DateTime(_month.year, _month.month).isAfter(DateTime(widget.firstDate.year, widget.firstDate.month));

  bool get _canGoOn =>
      DateTime(_month.year, _month.month).isBefore(DateTime(widget.lastDate.year, widget.lastDate.month));

  @override
  Widget build(BuildContext context) {
    final words = MaterialLocalizations.of(context);
    final theme = Theme.of(context);
    return Dialog(
      backgroundColor: Palette.card,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 20, 16, 8),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8),
              child: Text(
                _heading(words),
                style: theme.textTheme.titleLarge?.copyWith(color: Palette.ink, fontWeight: FontWeight.w600),
              ),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8),
              child: Text(
                widget.single
                    ? widget.labels.chooseDay
                    : _end == null
                    ? widget.labels.hint
                    : widget.labels.days(_end!.difference(_start!).inDays + 1),
                style: theme.textTheme.bodySmall?.copyWith(color: Palette.muted),
              ),
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: Padding(
                    padding: const EdgeInsetsDirectional.only(start: 8),
                    child: Text(
                      words.formatMonthYear(_month),
                      style: theme.textTheme.titleSmall?.copyWith(color: Palette.ink),
                    ),
                  ),
                ),
                IconButton(
                  tooltip: words.previousMonthTooltip,
                  onPressed: _canGoBack ? () => setState(() => _month = DateTime(_month.year, _month.month - 1)) : null,
                  icon: const Icon(Icons.chevron_left),
                ),
                IconButton(
                  tooltip: words.nextMonthTooltip,
                  onPressed: _canGoOn ? () => setState(() => _month = DateTime(_month.year, _month.month + 1)) : null,
                  icon: const Icon(Icons.chevron_right),
                ),
              ],
            ),
            _grid(words),
            const SizedBox(height: 12),
            // One full-width button at the bottom (owner, 13 Dec 2026), Cancel under it.
            FilledButton(
              style: FilledButton.styleFrom(
                backgroundColor: Palette.brand,
                minimumSize: const Size.fromHeight(48),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              ),
              onPressed: _start == null
                  ? null
                  : () => Navigator.of(context).pop(DateTimeRange(start: _start!, end: _end ?? _start!)),
              child: Text(
                widget.single
                    ? widget.labels.thisDay
                    : _end == null || _end == _start
                    ? widget.labels.oneDay
                    : widget.labels.theseDates,
              ),
            ),
            TextButton(onPressed: () => Navigator.of(context).pop(), child: Text(words.cancelButtonLabel)),
          ],
        ),
      ),
    );
  }

  String _heading(MaterialLocalizations words) {
    if (widget.single) return _start == null ? widget.labels.chooseDay : words.formatMediumDate(_start!);
    if (_start == null) return widget.labels.firstDay;
    final from = words.formatMediumDate(_start!);
    final to = _end == null ? widget.labels.lastDay : words.formatMediumDate(_end!);
    return '$from – $to';
  }

  Widget _grid(MaterialLocalizations words) {
    final firstWeekday = words.firstDayOfWeekIndex; // 0 = Sunday
    final days = DateUtils.getDaysInMonth(_month.year, _month.month);
    final lead = (DateTime(_month.year, _month.month).weekday % 7 - firstWeekday + 7) % 7;
    final names = [for (var i = 0; i < 7; i++) words.narrowWeekdays[(firstWeekday + i) % 7]];
    final cells = <Widget>[
      for (final name in names)
        Center(
          child: Text(
            name,
            style: TextStyle(color: Palette.muted, fontSize: 12, fontWeight: FontWeight.w600),
          ),
        ),
      for (var i = 0; i < lead; i++) const SizedBox.shrink(),
      for (var d = 1; d <= days; d++) _cell(DateTime(_month.year, _month.month, d)),
    ];
    return GridView.count(
      crossAxisCount: 7,
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      childAspectRatio: 1.1,
      children: cells,
    );
  }

  Widget _cell(DateTime day) {
    final enabled = !day.isBefore(widget.firstDate) && !day.isAfter(widget.lastDate);
    final edge = _isEdge(day);
    final between = _inRange(day) && !edge;
    final today = day == _day(DateTime.now());
    final band = _inRange(day) && _start != _end;
    final rtl = Directionality.of(context) == TextDirection.rtl;
    // The shaded band runs through the days between and reaches into the first and last day.
    final bandStart = day == _start ? (rtl ? Alignment.centerLeft : Alignment.centerRight) : null;
    final bandEnd = day == _end ? (rtl ? Alignment.centerRight : Alignment.centerLeft) : null;
    return Semantics(
      button: true,
      selected: edge || between,
      enabled: enabled,
      child: InkWell(
        onTap: enabled ? () => _tap(day) : null,
        customBorder: const CircleBorder(),
        child: Stack(
          alignment: Alignment.center,
          children: [
            if (band)
              Align(
                alignment: bandStart ?? bandEnd ?? Alignment.center,
                child: FractionallySizedBox(
                  widthFactor: (bandStart ?? bandEnd) == null ? 1 : 0.5,
                  heightFactor: 0.78,
                  child: ColoredBox(color: Palette.brandTint),
                ),
              ),
            Container(
              width: 38,
              height: 38,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: edge ? Palette.brand : null,
                border: today && !edge ? Border.all(color: Palette.brand) : null,
              ),
              child: Text(
                '${day.day}',
                style: TextStyle(
                  color: edge
                      ? Colors.white
                      : enabled
                      ? (between ? Palette.brandText : Palette.ink)
                      : Palette.muted.withValues(alpha: 0.5),
                  fontWeight: edge || between ? FontWeight.w600 : FontWeight.w400,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
