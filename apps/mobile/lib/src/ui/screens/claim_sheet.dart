import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../api/work_api.dart';
import '../../app/app_state.dart';
import '../../l10n/formats.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';
import '../widgets/document_picker.dart';
import 'ask_leave_sheet.dart';

/// "Claim overtime" or "Ask for a reimbursement" (Work ADR-0087): a type, the day, a from and to
/// time and a project for overtime or an amount for an expense, an optional or required document,
/// and a note. Approval only: the manager and HR decide, and HR pays an approved claim by hand.
/// Returns `true` when a claim was sent.
Future<bool?> showClaimSheet(BuildContext context, {required String kind, required List<ClaimType> types}) =>
    showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: Palette.page,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
      builder: (_) => _ClaimSheet(kind: kind, types: types.where((t) => t.kind == kind).toList()),
    );

class _ClaimSheet extends StatefulWidget {
  const _ClaimSheet({required this.kind, required this.types});

  final String kind;
  final List<ClaimType> types;

  @override
  State<_ClaimSheet> createState() => _ClaimSheetState();
}

class _ClaimSheetState extends State<_ClaimSheet> {
  String? _typeId;
  DateTime? _day;
  TimeOfDay? _start;
  TimeOfDay? _end;
  final _amount = TextEditingController();
  final _project = TextEditingController();
  final _note = TextEditingController();
  PickedDocument? _document;
  bool _sending = false;
  String? _error;

  bool get _overtime => widget.kind == 'overtime';
  ClaimType? get _type => widget.types.where((t) => t.id == _typeId).firstOrNull;

  @override
  void initState() {
    super.initState();
    if (widget.types.isNotEmpty) _typeId = widget.types.first.id;
  }

  @override
  void dispose() {
    _amount.dispose();
    _project.dispose();
    _note.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Semantics(
                    header: true,
                    child: Text(_overtime ? s.askOvertime : s.askReimbursement, style: app.type.title()),
                  ),
                ),
                IconButton(
                  tooltip: s.close,
                  onPressed: () => Navigator.of(context).pop(false),
                  icon: const Icon(Icons.close),
                ),
              ],
            ),
            const SizedBox(height: 12),
            if (widget.types.isEmpty)
              Text(s.noClaimTypes, style: app.type.body(color: Palette.muted))
            else
              ..._form(app),
          ],
        ),
      ),
    );
  }

  List<Widget> _form(AppState app) {
    final s = app.s;
    final type = app.type;
    return [
      Text(s.typeOfClaim, style: type.small(weight: FontWeight.w600)),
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
              side: BorderSide(color: t.id == _typeId ? Palette.brand : Palette.border),
              showCheckmark: false,
            ),
        ],
      ),
      const SizedBox(height: 18),
      DateBox(label: s.day, value: _day, onTap: _pickDay),
      const SizedBox(height: 12),
      if (_overtime) ...[
        Row(
          children: [
            Expanded(
              child: TimeBox(label: s.fromTime, value: _start, onTap: () => _pickTime(start: true)),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: TimeBox(label: s.toTime, value: _end, onTap: () => _pickTime(start: false)),
            ),
          ],
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _project,
          maxLength: 120,
          decoration: InputDecoration(labelText: s.project, counterText: ''),
        ),
      ] else
        TextField(
          controller: _amount,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          decoration: InputDecoration(labelText: s.amountIn(_type?.currency ?? 'JOD')),
        ),
      const SizedBox(height: 12),
      DocumentRow(
        name: _document?.name,
        onPickFile: () => _attach(pickDocumentFile),
        onTakePhoto: () => _attach(takeDocumentPhoto),
        onRemove: () => setState(() => _document = null),
      ),
      if (_type?.attachmentRequired == true && _document == null)
        Text(s.receiptNeeded, style: type.small(color: Palette.muted)),
      const SizedBox(height: 12),
      TextField(
        controller: _note,
        maxLength: 1000,
        minLines: 2,
        maxLines: 4,
        decoration: InputDecoration(labelText: s.claimNote, counterText: ''),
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
            : Text(s.send),
      ),
      const SizedBox(height: 8),
      Text(s.claimNotPaid, style: type.small(color: Palette.muted)),
    ];
  }

  Future<void> _pickDay() async {
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final picked = await showDatePicker(
      context: context,
      firstDate: today.subtract(const Duration(days: 365)),
      lastDate: today,
      initialDate: _day ?? today,
    );
    if (picked != null) setState(() => _day = picked);
  }

  Future<void> _pickTime({required bool start}) async {
    final picked = await showTimePicker(
      context: context,
      initialTime: (start ? _start : _end) ?? TimeOfDay(hour: start ? 17 : 19, minute: 0),
    );
    if (picked != null) setState(() => start ? _start = picked : _end = picked);
  }

  Future<void> _attach(Future<PickedDocument?> Function() pick) async {
    final PickedDocument? document;
    try {
      document = await pick();
    } on Object {
      // No camera, or the person refused the camera or files permission: nothing is attached.
      if (mounted) setState(() => _error = AppScope.read(context).s.couldNotAttach);
      return;
    }
    if (document == null || !mounted) return;
    final app = AppScope.read(context);
    if (document.bytes.length > maxDocument) return setState(() => _error = app.s.documentTooLarge);
    setState(() {
      _document = document;
      _error = null;
    });
  }

  static String _clock(TimeOfDay time) =>
      '${time.hour.toString().padLeft(2, '0')}:${time.minute.toString().padLeft(2, '0')}';

  /// What is missing before sending, in words; `null` when the form is complete.
  String? _missing(AppState app) {
    if (_typeId == null || _day == null) return app.s.pickDay;
    if (_overtime && (_start == null || _end == null)) return app.s.pickDayAndTimes;
    if (!_overtime && _amount.text.trim().isEmpty) return app.s.enterAmount;
    if (_type?.attachmentRequired == true && _document == null) return app.s.receiptNeeded;
    return null;
  }

  /// The document goes first, and the claim names what came back (ADR-0086, ADR-0087).
  Future<(bool, String?)> _uploaded(AppState app) async {
    final document = _document;
    if (document == null) return (true, null);
    final stored = await app.api.upload(
      '/me/leave/documents',
      document.bytes,
      mediaType: document.mediaType,
      fileName: document.name,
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
    final missing = _missing(app);
    if (missing != null) return setState(() => _error = missing);
    setState(() {
      _sending = true;
      _error = null;
    });
    final (uploadedOk, attachmentId) = await _uploaded(app);
    if (!uploadedOk) return;
    final project = _project.text.trim();
    final note = _note.text.trim();
    final sent = await app.api.post('/me/leave/claims', {
      'claimTypeId': _typeId,
      'workDate': Formats.civil(_day!),
      if (_overtime) 'startTime': _clock(_start!),
      if (_overtime) 'endTime': _clock(_end!),
      if (_overtime && project.isNotEmpty) 'project': project,
      if (!_overtime) 'amount': _amount.text.trim(),
      'attachmentId': ?attachmentId,
      if (note.isNotEmpty) 'note': note,
    }, (json) => json);
    if (sent is! ApiOk) return _fail(app, sent);
    if (!mounted) return;
    showToast(context, app.s.claimSent);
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
