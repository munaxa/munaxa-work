import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../api/work_api.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';

/// "Ask for a letter": which letter, its language, and optionally what it is for and whom it is
/// addressed to. Only the letters HR offers to employees are listed. Returns `true` when sent.
Future<bool?> showAskLetterSheet(BuildContext context, {required List<LetterType> types}) =>
    showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: Palette.page,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
      builder: (_) => _AskLetterSheet(types: types),
    );

class _AskLetterSheet extends StatefulWidget {
  const _AskLetterSheet({required this.types});

  final List<LetterType> types;

  @override
  State<_AskLetterSheet> createState() => _AskLetterSheetState();
}

class _AskLetterSheetState extends State<_AskLetterSheet> {
  /// The API's own limits on the two free-text fields.
  static const _maxText = 200;

  String? _typeId;
  late String _locale = AppScope.read(context).language;
  final _purpose = TextEditingController();
  final _addressee = TextEditingController();
  bool _sending = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    if (widget.types.length == 1) _typeId = widget.types.first.id;
  }

  @override
  void dispose() {
    _purpose.dispose();
    _addressee.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;
    final chosen = widget.types.where((t) => t.id == _typeId).firstOrNull;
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
                  child: Semantics(header: true, child: Text(s.askForLetter, style: type.title())),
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
              Text(s.noLetterTypes, style: type.body(color: Palette.muted)),
            ] else ...[
              const SizedBox(height: 12),
              Text(s.whichLetter, style: type.small(weight: FontWeight.w600)),
              const SizedBox(height: 8),
              CardBox(
                padding: EdgeInsets.zero,
                child: RadioGroup<String>(
                  groupValue: _typeId,
                  onChanged: (id) => setState(() => _typeId = id),
                  child: Column(
                    children: [
                      for (final (i, t) in widget.types.indexed) ...[
                        if (i > 0) const Divider(height: 1, color: Palette.hairline),
                        RadioListTile<String>(
                          value: t.id,
                          activeColor: Palette.brand,
                          title: Text(t.name.inLanguage(app.language) ?? s.letter, style: type.body()),
                          subtitle: t.needsApproval ? Text(s.letterNeedsApproval, style: type.small()) : null,
                        ),
                      ],
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 18),
              Text(s.letterLanguage, style: type.small(weight: FontWeight.w600)),
              const SizedBox(height: 8),
              SegmentedButton<String>(
                showSelectedIcon: false,
                segments: [
                  ButtonSegment(
                    value: 'en',
                    label: Text('English', style: const AppType('en').body()),
                  ),
                  ButtonSegment(
                    value: 'ar',
                    label: Text('العربية', style: const AppType('ar').body()),
                  ),
                ],
                selected: {_locale},
                onSelectionChanged: (value) => setState(() => _locale = value.first),
                style: SegmentedButton.styleFrom(
                  selectedBackgroundColor: Palette.brandTint,
                  selectedForegroundColor: Palette.brand,
                  side: const BorderSide(color: Palette.border),
                ),
              ),
              const SizedBox(height: 18),
              TextField(
                controller: _purpose,
                maxLength: _maxText,
                decoration: InputDecoration(
                  labelText: s.letterPurpose,
                  hintText: s.letterPurposeHint,
                  counterText: '',
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _addressee,
                maxLength: _maxText,
                decoration: InputDecoration(
                  labelText: s.letterAddressee,
                  hintText: s.letterAddresseeHint,
                  counterText: '',
                ),
              ),
              if (_error != null) ...[const SizedBox(height: 12), ErrorNote(_error!)],
              const SizedBox(height: 18),
              FilledButton(
                onPressed: _sending || chosen == null ? null : _send,
                child: _sending
                    ? const SizedBox(
                        width: 22,
                        height: 22,
                        child: CircularProgressIndicator(strokeWidth: 2.5, color: Palette.onBand),
                      )
                    : Text(s.sendLetterRequest),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Future<void> _send() async {
    final app = AppScope.read(context);
    final id = _typeId;
    if (id == null) return;
    setState(() {
      _sending = true;
      _error = null;
    });
    final purpose = _purpose.text.trim();
    final addressee = _addressee.text.trim();
    final sent = await app.api.post('/me/letters/requests', {
      'letterTemplateId': id,
      'locale': _locale,
      if (purpose.isNotEmpty) 'purpose': purpose,
      if (addressee.isNotEmpty) 'addressee': addressee,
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
    showToast(context, app.s.letterSent);
    Navigator.of(context).pop(true);
  }
}
