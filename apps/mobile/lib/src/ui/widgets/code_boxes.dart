import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../theme/theme.dart';
import 'common.dart';

/// The six-digit two-step code as six rounded gray boxes, three, a dash, three (owner, 16 Dec 2026:
/// "keep the 6 boxes rounded gray and put dash - in the middle", and no coloured ring when typing
/// starts). The same look as the Munaxa sign-in page on the web.
///
/// One real [TextField] sits over the boxes, so the phone still offers the code from the
/// authenticator or a text message ([AutofillHints.oneTimeCode]), a pasted code fills all six, and a
/// screen reader hears one labelled field. Its own text and cursor are invisible: the digits are
/// drawn in the boxes, with a thin caret in the next empty one while the field has focus. Digits run
/// left to right in Arabic too.
class CodeBoxes extends StatefulWidget {
  const CodeBoxes({
    super.key,
    required this.controller,
    required this.label,
    this.enabled = true,
    this.autofocus = true,
    this.onChanged,
    this.onSubmitted,
  });

  final TextEditingController controller;
  final String label;
  final bool enabled;
  final bool autofocus;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onSubmitted;

  @override
  State<CodeBoxes> createState() => _CodeBoxesState();
}

class _CodeBoxesState extends State<CodeBoxes> {
  final _focus = FocusNode();

  @override
  void initState() {
    super.initState();
    widget.controller.addListener(_redraw);
    _focus.addListener(_redraw);
  }

  @override
  void didUpdateWidget(CodeBoxes old) {
    super.didUpdateWidget(old);
    if (old.controller != widget.controller) {
      old.controller.removeListener(_redraw);
      widget.controller.addListener(_redraw);
    }
  }

  @override
  void dispose() {
    widget.controller.removeListener(_redraw);
    _focus.dispose();
    super.dispose();
  }

  void _redraw() {
    if (mounted) setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final type = AppScope.of(context).type;
    final digits = widget.controller.text;
    final focused = _focus.hasFocus;

    Widget box(int index) => Expanded(
      child: Container(
        height: 56,
        alignment: Alignment.center,
        decoration: BoxDecoration(color: Palette.neutralBg, borderRadius: BorderRadius.circular(14)),
        child: index < digits.length
            ? Text(digits[index], style: type.figure(size: 24))
            : focused && index == digits.length
            ? Container(width: 2, height: 24, color: Palette.ink)
            : null,
      ),
    );

    const gap = SizedBox(width: 8);
    final none = OutlineInputBorder(borderSide: BorderSide.none, borderRadius: BorderRadius.circular(14));
    return Directionality(
      textDirection: TextDirection.ltr,
      child: SizedBox(
        height: 56,
        child: Stack(
          children: [
            ExcludeSemantics(
              child: Row(
                children: [
                  box(0),
                  gap,
                  box(1),
                  gap,
                  box(2),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 8),
                    child: Container(
                      width: 12,
                      height: 2,
                      decoration: BoxDecoration(color: Palette.muted, borderRadius: BorderRadius.circular(1)),
                    ),
                  ),
                  box(3),
                  gap,
                  box(4),
                  gap,
                  box(5),
                ],
              ),
            ),
            Positioned.fill(
              child: Semantics(
                label: widget.label,
                child: TextField(
                  controller: widget.controller,
                  focusNode: _focus,
                  autofocus: widget.autofocus,
                  enabled: widget.enabled,
                  textDirection: TextDirection.ltr,
                  keyboardType: TextInputType.number,
                  autofillHints: const [AutofillHints.oneTimeCode],
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
                  autocorrect: false,
                  enableSuggestions: false,
                  enableInteractiveSelection: false,
                  showCursor: false,
                  cursorColor: Colors.transparent,
                  style: const TextStyle(color: Colors.transparent, fontSize: 1, height: 1),
                  decoration: InputDecoration(
                    filled: false,
                    border: none,
                    enabledBorder: none,
                    focusedBorder: none,
                    disabledBorder: none,
                    contentPadding: EdgeInsets.zero,
                    counterText: '',
                  ),
                  onChanged: widget.onChanged,
                  onSubmitted: widget.onSubmitted,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
