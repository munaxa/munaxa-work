import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../api/work_api.dart';
import '../../app/app_state.dart';
import '../../l10n/formats.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';

/// "Ask for leave": a type, the first and last day (or one day and a from and to time, for leave
/// counted in hours), an optional document such as a sick note, an optional note for HR, one button.
/// Returns `true` when a request was sent.
Future<bool?> showAskLeaveSheet(
  BuildContext context, {
  required List<LeaveType> types,
  required List<LeaveBalance> balances,
}) => showModalBottomSheet<bool>(
  context: context,
  isScrollControlled: true,
  useSafeArea: true,
  backgroundColor: Palette.page,
  shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
  builder: (_) => _AskLeaveSheet(types: types, balances: balances),
);

/// The largest document the API takes, and the kinds it takes (ADR-0086).
const maxDocument = 5 * 1024 * 1024;
const documentTypes = {
  'pdf': 'application/pdf',
  'jpg': 'image/jpeg',
  'jpeg': 'image/jpeg',
  'png': 'image/png',
};

class _AskLeaveSheet extends StatefulWidget {
  const _AskLeaveSheet({required this.types, required this.balances});

  final List<LeaveType> types;
  final List<LeaveBalance> balances;

  @override
  State<_AskLeaveSheet> createState() => _AskLeaveSheetState();
}

class _AskLeaveSheetState extends State<_AskLeaveSheet> {
  String? _typeId;
  DateTimeRange? _dates;
  final _note = TextEditingController();
  TimeOfDay? _start;
  TimeOfDay? _end;
  PlatformFile? _document;
  List<int>? _documentBytes;
  bool _sending = false;
  String? _error;


  bool get _hourly => widget.types.where((t) => t.id == _typeId).firstOrNull?.unit == 'hours';

  @override
  void initState() {
    super.initState();
    if (widget.types.isNotEmpty) _typeId = widget.types.first.id;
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
    final balance = widget.balances.where((b) => b.leaveTypeId == _typeId).firstOrNull;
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
                  child: Semantics(header: true, child: Text(s.askForLeave, style: type.title())),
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
              Text(s.typeOfLeave, style: type.small(weight: FontWeight.w600)),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final t in widget.types)
                    ChoiceChip(
                      label: Text(t.name.inLanguage(app.language) ?? ''),
                      selected: t.id == _typeId,
                      onSelected: (_) => setState(() => _typeId = t.id),
                      selectedColor: Palette.brandTint,
                      labelStyle: type.body(
                        color: t.id == _typeId ? Palette.brand : Palette.ink,
                        weight: t.id == _typeId ? FontWeight.w600 : FontWeight.w400,
                      ),
                      side: BorderSide(color: t.id == _typeId ? Palette.brand : Palette.border),
                      showCheckmark: false,
                    ),
                ],
              ),
              if (balance != null) ...[
                const SizedBox(height: 8),
                Text(s.hoursAvailable(app.formats.hours(balance.availableMinutes)), style: type.small()),
              ],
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
              DocumentRow(
                name: _document?.name,
                onPick: _pickDocument,
                onRemove: () => setState(() {
                  _document = null;
                  _documentBytes = null;
                }),
              ),
              const SizedBox(height: 18),
              TextField(
                controller: _note,
                maxLength: 500,
                minLines: 2,
                maxLines: 4,
                decoration: InputDecoration(
                  labelText: s.noteForHr,
                  helperText: s.noteForHrHelp,
                  counterText: '',
                ),
              ),
              if (_error != null) ...[
                const SizedBox(height: 12),
                Text(
                  _error!,
                  style: type.small(color: Palette.danger, weight: FontWeight.w600),
                ),
              ],
              const SizedBox(height: 18),
              FilledButton(
                onPressed: _sending ? null : _send,
                child: _sending
                    ? const SizedBox(
                        width: 22,
                        height: 22,
                        child: CircularProgressIndicator(strokeWidth: 2.5, color: Palette.onBand),
                      )
                    : Text(manager == null ? s.send : s.sendTo(manager)),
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
    final picked = await showDateRangePicker(
      context: context,
      firstDate: today.subtract(const Duration(days: 60)),
      lastDate: today.add(const Duration(days: 400)),
      initialDateRange: _dates,
      currentDate: today,
    );
    if (picked != null) setState(() => _dates = picked);
  }

  Future<void> _pickDay() async {
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final picked = await showDatePicker(
      context: context,
      firstDate: today.subtract(const Duration(days: 60)),
      lastDate: today.add(const Duration(days: 400)),
      initialDate: _dates?.start ?? today,
    );
    if (picked != null) setState(() => _dates = DateTimeRange(start: picked, end: picked));
  }

  Future<void> _pickTime({required bool start}) async {
    final picked = await showTimePicker(
      context: context,
      initialTime: (start ? _start : _end) ?? TimeOfDay(hour: start ? 9 : 11, minute: 0),
    );
    if (picked != null) setState(() => start ? _start = picked : _end = picked);
  }

  Future<void> _pickDocument() async {
    final file = await FilePicker.pickFile(
      type: FileType.custom,
      allowedExtensions: documentTypes.keys.toList(),
    );
    if (file == null || !mounted) return;
    final bytes = await file.readAsBytes();
    if (!mounted) return;
    final app = AppScope.read(context);
    if (bytes.length > maxDocument) return setState(() => _error = app.s.documentTooLarge);
    setState(() {
      _document = file;
      _documentBytes = bytes;
      _error = null;
    });
  }

  static String _clock(TimeOfDay time) =>
      '${time.hour.toString().padLeft(2, '0')}:${time.minute.toString().padLeft(2, '0')}';

  /// The document, uploaded first: the request names what came back, and only this person's
  /// request for this job can claim it (ADR-0086). `null` when there is none; a failure stops here.
  Future<(bool, String?)> _uploaded(AppState app) async {
    final file = _document;
    final bytes = _documentBytes;
    if (file == null || bytes == null) return (true, null);
    final type = documentTypes[(file.extension ?? '').toLowerCase()] ?? 'application/octet-stream';
    final stored = await app.api.upload(
      '/me/leave/documents',
      bytes,
      mediaType: type,
      fileName: file.name,
      parse: (json) => (json as Map<String, Object?>?)?['attachmentId'] as String?,
    );
    if (stored is! ApiOk<String?>) {
      _fail(app, stored);
      return (false, null);
    }
    return (true, stored.value);
  }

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
    final (uploadedOk, attachmentId) = await _uploaded(app);
    if (!uploadedOk) return;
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
      'attachmentId': ?attachmentId,
      if (note.isNotEmpty) 'justification': note,
    }, LeaveRequest.from);
    if (draft is! ApiOk<LeaveRequest>) return _fail(app, draft);
    final sent = await app.api.post('/me/leave/requests/${draft.value.id}/submission', {
      'expectedVersion': draft.value.version,
    }, LeaveRequest.from);
    if (sent is! ApiOk<LeaveRequest>) return _fail(app, sent);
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

/// The optional document: a button to choose one, or its name and a way to take it off again.
class DocumentRow extends StatelessWidget {
  const DocumentRow({super.key, required this.name, required this.onPick, required this.onRemove});

  final String? name;
  final VoidCallback onPick;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    if (name == null) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          OutlinedButton.icon(
            onPressed: onPick,
            icon: const Icon(Icons.attach_file),
            label: Text(s.attachDocument),
          ),
          const SizedBox(height: 4),
          Text(s.attachDocumentHelp, style: app.type.small(color: Palette.muted)),
        ],
      );
    }
    return Row(
      children: [
        const Icon(Icons.description_outlined, color: Palette.brand),
        const SizedBox(width: 8),
        Expanded(
          child: Text(name!, style: app.type.body(), overflow: TextOverflow.ellipsis),
        ),
        IconButton(tooltip: s.removeDocument, onPressed: onRemove, icon: const Icon(Icons.close)),
      ],
    );
  }
}
