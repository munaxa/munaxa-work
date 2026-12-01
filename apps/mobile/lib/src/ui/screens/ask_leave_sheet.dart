import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../api/work_api.dart';
import '../../app/app_state.dart';
import '../../l10n/formats.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';

/// "Ask for leave": a type, the first and last day, an optional note for HR, one button.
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
  bool _sending = false;
  String? _error;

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
              Row(
                children: [
                  Expanded(
                    child: _DateBox(label: s.from, value: _dates?.start, onTap: _pickDates),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: _DateBox(label: s.to, value: _dates?.end, onTap: _pickDates),
                  ),
                ],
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

  Future<void> _send() async {
    final app = AppScope.read(context);
    final dates = _dates;
    if (_typeId == null || dates == null) {
      setState(() => _error = app.s.pickDates);
      return;
    }
    setState(() {
      _sending = true;
      _error = null;
    });
    final note = _note.text.trim();
    final draft = await app.api.post('/me/leave/requests', {
      'leaveTypeId': _typeId,
      'fromDate': Formats.civil(dates.start),
      'toDate': Formats.civil(dates.end),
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

class _DateBox extends StatelessWidget {
  const _DateBox({required this.label, required this.value, required this.onTap});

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
