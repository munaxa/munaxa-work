import 'package:flutter/material.dart';

import '../../api/work_api.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';
import '../widgets/list_picker.dart';
import '../widgets/range_calendar.dart';

/// "Ask HR to fix a punch" (owner, 10 Dec 2026): which day, which punch, the real time and what
/// happened. Nothing changes until HR approves. Returns `true` when sent.
Future<bool?> showFixRequestSheet(
  BuildContext context, {
  required String today,
  required int days,
  String? date,
  bool clockOut = false,
}) => showModalBottomSheet<bool>(
  context: context,
  isScrollControlled: true,
  useSafeArea: true,
  backgroundColor: Palette.page,
  shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
  builder: (_) => _FixRequestSheet(today: today, days: days, date: date, clockOut: clockOut),
);

/// The days a request may be for: today and the [days] before it, newest first, as `YYYY-MM-DD`.
List<String> requestableDays(String today, int days) {
  final start = DateTime.tryParse(today) ?? DateTime.now();
  final first = DateTime.utc(start.year, start.month, start.day);
  return [for (var i = 0; i <= days; i++) first.subtract(Duration(days: i)).toIso8601String().substring(0, 10)];
}

class _FixRequestSheet extends StatefulWidget {
  const _FixRequestSheet({required this.today, required this.days, this.date, this.clockOut = false});

  final String today;
  final int days;
  final String? date;
  final bool clockOut;

  @override
  State<_FixRequestSheet> createState() => _FixRequestSheetState();
}

class _FixRequestSheetState extends State<_FixRequestSheet> {
  /// The API's own limit on the reason.
  static const _maxReason = 500;

  late final List<String> _days = requestableDays(widget.today, widget.days);

  /// The missed day the employee tapped, or nothing: "Ask HR to add a punch" lets them choose the
  /// day themselves (owner test, 14 Dec 2026), never today by default.
  late String? _date = _days.contains(widget.date) ? widget.date : null;
  late bool _clockOut = widget.clockOut;
  TimeOfDay? _time;
  final _reason = TextEditingController();
  bool _sending = false;
  String? _error;

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;
    final time = _time;
    final ready = _date != null && time != null && _reason.text.trim().isNotEmpty;
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 24),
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
                  child: Semantics(header: true, child: Text(s.fixPunchTitle, style: type.title())),
                ),
                IconButton(
                  tooltip: s.close,
                  onPressed: () => Navigator.of(context).pop(false),
                  icon: const Icon(Icons.close),
                ),
              ],
            ),
            Text(s.missedPunchHint, style: type.small()),
            const SizedBox(height: 16),
            ListPickerField<String>(
              key: const Key('fix-day'),
              title: s.whichDay,
              label: s.whichDay,
              hint: s.chooseDay,
              selected: _date,
              sections: [
                ListSection(
                  choices: [for (final day in _days) ListChoice(value: day, label: app.formats.dayLabel(day))],
                ),
              ],
              onSelected: (day) => setState(() => _date = day),
            ),
            const SizedBox(height: 16),
            Text(s.whichPunch, style: type.small(weight: FontWeight.w600)),
            const SizedBox(height: 8),
            SegmentedButton<bool>(
              showSelectedIcon: false,
              segments: [
                ButtonSegment(value: false, label: Text(s.clockInWord)),
                ButtonSegment(value: true, label: Text(s.clockOutWord)),
              ],
              selected: {_clockOut},
              onSelectionChanged: (value) => setState(() => _clockOut = value.first),
              style: SegmentedButton.styleFrom(
                selectedBackgroundColor: Palette.brandTint,
                selectedForegroundColor: Palette.brandText,
                side: BorderSide(color: Palette.border),
              ),
            ),
            const SizedBox(height: 16),
            OutlinedButton.icon(
              key: const Key('fix-time'),
              onPressed: _pickTime,
              icon: const Icon(Icons.schedule),
              label: Text(time == null ? s.realTime : '${s.realTime}: ${time.format(context)}', style: type.body()),
            ),
            const SizedBox(height: 16),
            TextField(
              key: const Key('fix-reason'),
              controller: _reason,
              maxLength: _maxReason,
              maxLines: 3,
              minLines: 2,
              onChanged: (_) => setState(() {}),
              decoration: InputDecoration(labelText: s.whatHappened, hintText: s.whatHappenedHint),
            ),
            if (_error != null) ...[const SizedBox(height: 12), ErrorNote(_error!)],
            const SizedBox(height: 18),
            OnlineOnly(
              child: FilledButton(
                key: const Key('fix-send'),
                onPressed: _sending || !ready ? null : _send,
                child: _sending
                    ? SizedBox(
                        width: 22,
                        height: 22,
                        child: CircularProgressIndicator(strokeWidth: 2.5, color: Palette.onBand),
                      )
                    : Text(s.sendToHr),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _pickTime() async {
    final picked = await showTimeWheel(
      context,
      s: AppScope.read(context).s,
      initial: _time ?? (_clockOut ? const TimeOfDay(hour: 17, minute: 0) : const TimeOfDay(hour: 8, minute: 0)),
    );
    if (picked != null && mounted) setState(() => _time = picked);
  }

  Future<void> _send() async {
    final app = AppScope.read(context);
    final time = _time;
    final date = _date;
    final day = date == null ? null : DateTime.tryParse(date);
    if (time == null || date == null || day == null) return;
    setState(() {
      _sending = true;
      _error = null;
    });
    // The time as the phone's clock reads it on that day; the server checks it belongs to the day.
    final at = DateTime(day.year, day.month, day.day, time.hour, time.minute);
    final sent = await app.api.post('/me/attendance/corrections', {
      'attendanceDate': date,
      'punchKind': _clockOut ? 'clock_out' : 'clock_in',
      'occurredAt': at.toUtc().toIso8601String(),
      'reason': _reason.text.trim(),
    }, (json) => json);
    if (!mounted) return;
    if (sent is ApiSignedOut) {
      Navigator.of(context).pop(false);
      await app.signOut();
      return;
    }
    if (sent is! ApiOk) {
      setState(() {
        _sending = false;
        _error = problemText(app, sent);
      });
      return;
    }
    showToast(context, app.s.fixRequestSent);
    Navigator.of(context).pop(true);
  }
}
