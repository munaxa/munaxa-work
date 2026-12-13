import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../api/work_api.dart';
import '../../app/app_state.dart';
import '../../l10n/formats.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';
import '../widgets/document_picker.dart';
import '../widgets/range_calendar.dart';

/// "Ask for leave": a type, the first and last day (or one day and a from and to time, for leave
/// counted in hours), an optional document such as a sick note, an optional note for HR, one button.
/// Returns `true` when a request was sent.
///
/// Leave in days and leave in hours are asked for apart (owner, 13 Dec 2026): [hourly] picks which,
/// and the types come in one dropdown. With [onWorkFromHome], the day dropdown also offers "Work
/// from home", which closes this sheet and opens that claim instead.
Future<bool?> showAskLeaveSheet(
  BuildContext context, {
  required List<LeaveType> types,
  required List<LeaveBalance> balances,
  bool hourly = false,
  VoidCallback? onWorkFromHome,
}) => showModalBottomSheet<bool>(
  context: context,
  isScrollControlled: true,
  useSafeArea: true,
  backgroundColor: Palette.page,
  shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
  builder: (_) => _AskLeaveSheet(
    types: types.where((t) => (t.unit == 'hours') == hourly).toList(),
    balances: balances,
    hourlyOnly: hourly,
    onWorkFromHome: onWorkFromHome,
  ),
);

class _AskLeaveSheet extends StatefulWidget {
  const _AskLeaveSheet({required this.types, required this.balances, required this.hourlyOnly, this.onWorkFromHome});

  final List<LeaveType> types;
  final List<LeaveBalance> balances;
  final bool hourlyOnly;
  final VoidCallback? onWorkFromHome;

  @override
  State<_AskLeaveSheet> createState() => _AskLeaveSheetState();
}

class _AskLeaveSheetState extends State<_AskLeaveSheet> {
  String? _typeId;
  DateTimeRange? _dates;
  final _note = TextEditingController();
  TimeOfDay? _start;
  TimeOfDay? _end;
  final List<PickedDocument> _documents = [];
  bool _sending = false;
  String? _error;

  bool get _hourly => widget.types.where((t) => t.id == _typeId).firstOrNull?.unit == 'hours';

  /// Annual leave first and already chosen (owner ask, 6 Dec 2026): it is what people ask for most.
  @override
  void initState() {
    super.initState();
    _typeId = defaultLeaveType(widget.types)?.id;
  }

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;
    final manager = app.me?.manager?.name.inLanguage(app.language);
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
                  child: Semantics(
                    header: true,
                    child: Text(widget.hourlyOnly ? s.askForHourlyLeave : s.askForLeave, style: type.title()),
                  ),
                ),
                IconButton(
                  tooltip: s.close,
                  onPressed: () => Navigator.of(context).pop(false),
                  icon: const Icon(Icons.close),
                ),
              ],
            ),
            if (widget.types.isEmpty) ...[
              const SizedBox(height: 12),
              Text(s.noLeaveTypes, style: type.body(color: Palette.muted)),
            ] else ...[
              const SizedBox(height: 12),
              Text(widget.hourlyOnly ? s.typeOfHourlyLeave : s.typeOfLeave, style: type.small(weight: FontWeight.w600)),
              const SizedBox(height: 8),
              LeaveTypeDropdown(
                types: widget.types,
                balances: widget.balances,
                selectedId: _typeId,
                onSelected: (id) => setState(() => _typeId = id),
                onWorkFromHome: widget.onWorkFromHome == null
                    ? null
                    : () {
                        Navigator.of(context).pop(false);
                        widget.onWorkFromHome!();
                      },
              ),
              const SizedBox(height: 18),
              if (_hourly)
                _HoursRow(
                  day: _dates?.start,
                  start: _start,
                  end: _end,
                  onDay: _pickDay,
                  onStart: () => _pickTime(start: true),
                  onEnd: () => _pickTime(start: false),
                )
              else
                Row(
                  children: [
                    Expanded(
                      child: DateBox(label: s.from, value: _dates?.start, onTap: _pickDates),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: DateBox(label: s.to, value: _dates?.end, onTap: _pickDates),
                    ),
                  ],
                ),
              const SizedBox(height: 12),
              DocumentsBox(
                names: [for (final document in _documents) document.name],
                onPickFile: () => _attach(pickDocumentFile),
                onTakePhoto: () => _attach(takeDocumentPhoto),
                onRemove: (index) => setState(() => _documents.removeAt(index)),
              ),
              const SizedBox(height: 18),
              TextField(
                controller: _note,
                maxLength: 500,
                minLines: 2,
                maxLines: 4,
                decoration: InputDecoration(labelText: s.noteForHr, helperText: s.noteForHrHelp, counterText: ''),
              ),
              if (_error != null) ...[
                const SizedBox(height: 12),
                Text(
                  _error!,
                  style: type.small(color: Palette.danger, weight: FontWeight.w600),
                ),
              ],
              const SizedBox(height: 18),
              OnlineOnly(
                child: FilledButton(
                  onPressed: _sending ? null : _send,
                  child: _sending
                      ? SizedBox(
                          width: 22,
                          height: 22,
                          child: CircularProgressIndicator(strokeWidth: 2.5, color: Palette.onBand),
                        )
                      : Text(manager == null ? s.send : s.sendTo(manager)),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Future<void> _pickDates() async {
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final s = AppScope.read(context).s;
    // The small pop-up calendar, as for overtime (owner, 13 Dec 2026): first tap, last tap.
    final picked = await showRangeCalendar(
      context,
      firstDate: today.subtract(const Duration(days: 60)),
      lastDate: today.add(const Duration(days: 400)),
      initial: _dates,
      labels: calendarLabels(s),
    );
    if (picked != null) setState(() => _dates = picked);
  }

  Future<void> _pickDay() async {
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final picked = await showDayCalendar(
      context,
      firstDate: today.subtract(const Duration(days: 60)),
      lastDate: today.add(const Duration(days: 400)),
      initial: _dates?.start ?? today,
      s: AppScope.read(context).s,
    );
    if (picked != null) setState(() => _dates = DateTimeRange(start: picked, end: picked));
  }

  Future<void> _pickTime({required bool start}) async {
    final picked = await showTimeWheel(
      context,
      s: AppScope.read(context).s,
      initial: (start ? _start : _end) ?? TimeOfDay(hour: start ? 9 : 11, minute: 0),
    );
    if (picked != null) setState(() => start ? _start = picked : _end = picked);
  }

  Future<void> _attach(Future<PickedDocument?> Function() pick) async {
    final problem = await addDocument(AppScope.read(context).s, _documents, pick);
    if (mounted) setState(() => _error = problem);
  }

  static String _clock(TimeOfDay time) =>
      '${time.hour.toString().padLeft(2, '0')}:${time.minute.toString().padLeft(2, '0')}';

  Future<void> _send() async {
    final app = AppScope.read(context);
    final dates = _dates;
    if (_typeId == null || dates == null || (_hourly && (_start == null || _end == null))) {
      setState(() => _error = _hourly ? app.s.pickDayAndTimes : app.s.pickDates);
      return;
    }
    setState(() {
      _sending = true;
      _error = null;
    });
    final (attachmentIds, failed) = await uploadDocuments(app, _documents);
    if (attachmentIds == null) return _fail(app, failed!);
    final note = _note.text.trim();
    final day = Formats.civil(dates.start);
    final draft = await app.api.post('/me/leave/requests', {
      'leaveTypeId': _typeId,
      'fromDate': day,
      'toDate': Formats.civil(dates.end),
      if (_hourly)
        'portions': [
          {'onDate': day, 'portion': 'hours', 'startLocal': _clock(_start!), 'endLocal': _clock(_end!)},
        ],
      if (attachmentIds.isNotEmpty) 'attachmentIds': attachmentIds,
      if (note.isNotEmpty) 'justification': note,
    }, LeaveRequest.from);
    if (draft is! ApiOk<LeaveRequest>) return _fail(app, draft);
    // Raising answers the new request's id but not its version, and a new draft is always version
    // 1 (the employee portal sends 1 too). Sending the parsed 0 was refused with a 400, which the
    // app showed as "Could not reach Munaxa Work" (owner test, 6 Dec 2026).
    final version = draft.value.version > 0 ? draft.value.version : 1;
    final sent = await app.api.post('/me/leave/requests/${draft.value.id}/submission', {
      'expectedVersion': version,
    }, LeaveRequest.from);
    if (sent is! ApiOk<LeaveRequest>) {
      // Take the unsent draft back, so it does not stay in the list or hold these days. A send
      // that did go through has moved past version 1, so this cannot take back a sent request.
      await app.api.post('/me/leave/requests/${draft.value.id}/withdrawal', {'expectedVersion': version}, (_) => null);
      return _fail(app, sent);
    }
    if (!mounted) return;
    showToast(context, sent.value.approved ? app.s.leaveApprovedNow : app.s.leaveSent);
    Navigator.of(context).pop(true);
  }

  void _fail(AppState app, ApiResult<Object?> result) {
    if (!mounted) return;
    setState(() {
      _sending = false;
      _error = problemText(app, result);
    });
  }
}

class DateBox extends StatelessWidget {
  const DateBox({super.key, required this.label, required this.value, required this.onTap});

  final String label;
  final DateTime? value;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    return CardBox(
      onTap: onTap,
      radius: 12,
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: app.type.small()),
          const SizedBox(height: 2),
          Text(value == null ? '—' : app.formats.shortDate(Formats.civil(value!)), style: app.type.strong()),
        ],
      ),
    );
  }
}

/// One day and a from and to time, for leave counted in hours.
class _HoursRow extends StatelessWidget {
  const _HoursRow({
    required this.day,
    required this.start,
    required this.end,
    required this.onDay,
    required this.onStart,
    required this.onEnd,
  });

  final DateTime? day;
  final TimeOfDay? start;
  final TimeOfDay? end;
  final VoidCallback onDay;
  final VoidCallback onStart;
  final VoidCallback onEnd;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        DateBox(label: s.day, value: day, onTap: onDay),
        const SizedBox(height: 12),
        Row(
          children: [
            Expanded(
              child: TimeBox(label: s.fromTime, value: start, onTap: onStart),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: TimeBox(label: s.toTime, value: end, onTap: onEnd),
            ),
          ],
        ),
      ],
    );
  }
}

class TimeBox extends StatelessWidget {
  const TimeBox({super.key, required this.label, required this.value, required this.onTap});

  final String label;
  final TimeOfDay? value;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    return CardBox(
      onTap: onTap,
      radius: 12,
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: app.type.small()),
          const SizedBox(height: 2),
          Text(value == null ? '—' : value!.format(context), style: app.type.strong()),
        ],
      ),
    );
  }
}

/// The leave type to choose before the person touches anything: Annual leave when the company has
/// it (by its code, else by its English name), otherwise the first day type, otherwise the first.
LeaveType? defaultLeaveType(List<LeaveType> types) {
  if (types.isEmpty) return null;
  return types.where((t) => t.code == 'annual').firstOrNull ??
      types.where((t) => (t.name.en ?? '').toLowerCase().startsWith('annual')).firstOrNull ??
      types.where((t) => t.unit != 'hours').firstOrNull ??
      types.first;
}

/// The leave types in one dropdown (owner, 13 Dec 2026): Annual leave first, then the rest in the
/// company's order, each with what is left of it; for leave in days, "Work from home" under "At
/// work" at the end, when it is offered.
class LeaveTypeDropdown extends StatelessWidget {
  const LeaveTypeDropdown({
    super.key,
    required this.types,
    required this.balances,
    required this.selectedId,
    required this.onSelected,
    this.onWorkFromHome,
  });

  static const _workFromHome = '__work_from_home__';

  final List<LeaveType> types;
  final List<LeaveBalance> balances;
  final String? selectedId;
  final ValueChanged<String> onSelected;
  final VoidCallback? onWorkFromHome;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final annual = defaultLeaveType(types);
    final ordered = [...types.where((t) => t == annual), ...types.where((t) => t != annual)];
    final today = civilDate(DateTime.now());
    String? left(LeaveType t) {
      final balance = balanceFor(balances, t.id, today);
      if (balance == null) return null;
      return t.unit == 'hours'
          ? app.formats.hours(balance.availableMinutes)
          : app.formats.days(balance.availableMinutes);
    }

    final items = <DropdownMenuItem<String>>[
      for (final t in ordered)
        DropdownMenuItem(
          value: t.id,
          child: Row(
            children: [
              Expanded(child: Text(t.name.inLanguage(app.language) ?? '', overflow: TextOverflow.ellipsis)),
              if (left(t) != null) Text(left(t)!, style: app.type.small(color: Palette.muted)),
            ],
          ),
        ),
      if (onWorkFromHome != null) ...[
        DropdownMenuItem(
          enabled: false,
          child: Text(
            s.atWork,
            style: app.type.small(color: Palette.muted, weight: FontWeight.w600),
          ),
        ),
        DropdownMenuItem(value: _workFromHome, child: Text(s.workFromHome)),
      ],
    ];
    return DropdownButtonFormField<String>(
      initialValue: selectedId,
      isExpanded: true,
      hint: Text(s.chooseLeaveType),
      decoration: InputDecoration(
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      ),
      items: items,
      selectedItemBuilder: (_) => [
        for (final item in items)
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: Text(
              item.value == _workFromHome
                  ? s.workFromHome
                  : types.where((t) => t.id == item.value).firstOrNull?.name.inLanguage(app.language) ?? '',
            ),
          ),
      ],
      onChanged: (id) {
        if (id == null) return;
        if (id == _workFromHome) return onWorkFromHome?.call();
        onSelected(id);
      },
    );
  }
}
