import 'package:flutter/material.dart';

import 'common.dart';
import '../../theme/theme.dart';

/// One choice in a [ListPickerField]: what it is called, and an optional note at its end (what is
/// left of a leave type, for example).
class ListChoice<T> {
  const ListChoice({required this.value, required this.label, this.trailing, this.icon});

  final T value;
  final String label;
  final String? trailing;
  final IconData? icon;
}

/// A group of choices under a small heading ("In days", "At work"). A section without a heading
/// shows its choices only.
class ListSection<T> {
  const ListSection({this.heading, required this.choices});

  final String? heading;
  final List<ListChoice<T>> choices;
}

/// The app's one way to choose from a list (owner test, 14 Dec 2026: "open in a proper list, not
/// full width, and let the user go back"). It looks like the other fields of a form; tapped, a list
/// rises from the bottom with a back arrow and a title, the chosen line marked. Back, the arrow, a
/// tap outside or a swipe down leaves the choice as it was.
class ListPickerField<T> extends StatelessWidget {
  const ListPickerField({
    super.key,
    required this.title,
    required this.sections,
    required this.selected,
    required this.onSelected,
    this.hint,
    this.label,
  });

  /// The title of the list when it is open, and the field's name for screen readers.
  final String title;
  final List<ListSection<T>> sections;
  final T? selected;
  final ValueChanged<T> onSelected;

  /// Shown in the field while nothing is chosen.
  final String? hint;

  /// A small name above the value inside the field ("Day").
  final String? label;

  ListChoice<T>? get _chosen {
    for (final section in sections) {
      for (final choice in section.choices) {
        if (choice.value == selected) return choice;
      }
    }
    return null;
  }

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final type = app.type;
    final chosen = _chosen;
    return Semantics(
      button: true,
      label: title,
      value: chosen?.label ?? hint,
      excludeSemantics: true,
      child: Material(
        color: Palette.card,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(color: Palette.border),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () async {
            final picked = await showListPicker<T>(context, title: title, sections: sections, selected: selected);
            if (picked != null) onSelected(picked.value);
          },
          child: Padding(
            padding: const EdgeInsetsDirectional.fromSTEB(14, 10, 10, 10),
            child: Row(
              children: [
                if (chosen?.icon != null) ...[
                  Icon(chosen!.icon, size: 20, color: Palette.brandText),
                  const SizedBox(width: 10),
                ],
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (label != null) Text(label!, style: type.tiny()),
                      Text(
                        chosen?.label ?? hint ?? '',
                        overflow: TextOverflow.ellipsis,
                        style: type.body(color: chosen == null ? Palette.muted : Palette.ink),
                      ),
                    ],
                  ),
                ),
                if (chosen?.trailing != null) ...[
                  const SizedBox(width: 8),
                  Text(chosen!.trailing!, style: type.small()),
                ],
                const SizedBox(width: 4),
                Icon(Icons.keyboard_arrow_down_rounded, color: Palette.muted),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Opens the list of [sections] from the bottom. Returns the choice tapped, or `null` when the
/// person went back without choosing.
Future<ListChoice<T>?> showListPicker<T>(
  BuildContext context, {
  required String title,
  required List<ListSection<T>> sections,
  T? selected,
}) => showModalBottomSheet<ListChoice<T>>(
  context: context,
  isScrollControlled: true,
  useSafeArea: true,
  backgroundColor: Palette.card,
  builder: (_) => _ListPickerSheet<T>(title: title, sections: sections, selected: selected),
);

class _ListPickerSheet<T> extends StatelessWidget {
  const _ListPickerSheet({required this.title, required this.sections, this.selected});

  final String title;
  final List<ListSection<T>> sections;
  final T? selected;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;
    // As tall as its lines, never more than three quarters of the screen: the page stays in view
    // above it, so it reads as a list over the form rather than a new screen.
    final maxHeight = MediaQuery.sizeOf(context).height * 0.75;
    return ConstrainedBox(
      constraints: BoxConstraints(maxHeight: maxHeight),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const SizedBox(height: 10),
          Center(
            child: Container(
              width: 40,
              height: 4,
              decoration: BoxDecoration(color: Palette.border, borderRadius: BorderRadius.circular(2)),
            ),
          ),
          Padding(
            padding: const EdgeInsetsDirectional.fromSTEB(4, 6, 16, 6),
            child: Row(
              children: [
                IconButton(
                  key: const Key('list-picker-back'),
                  tooltip: s.back,
                  onPressed: () => Navigator.of(context).pop(),
                  // Points to the start of the line: left in English, right in Arabic.
                  icon: const BackButtonIcon(),
                ),
                const SizedBox(width: 4),
                Expanded(
                  child: Semantics(header: true, child: Text(title, style: type.heading())),
                ),
              ],
            ),
          ),
          Divider(height: 1, color: Palette.hairline),
          Flexible(
            child: ListView(
              shrinkWrap: true,
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 16),
              children: [
                for (final section in sections) ...[
                  if (section.heading != null)
                    Padding(
                      padding: const EdgeInsetsDirectional.fromSTEB(12, 12, 12, 6),
                      child: Text(
                        section.heading!.toUpperCase(),
                        style: type.tiny(color: Palette.muted, weight: FontWeight.w600).copyWith(letterSpacing: .6),
                      ),
                    ),
                  for (final choice in section.choices) _Line<T>(choice: choice, chosen: choice.value == selected),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _Line<T> extends StatelessWidget {
  const _Line({required this.choice, required this.chosen});

  final ListChoice<T> choice;
  final bool chosen;

  @override
  Widget build(BuildContext context) {
    final type = AppScope.of(context).type;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Material(
        color: chosen ? Palette.brandTint : Colors.transparent,
        borderRadius: BorderRadius.circular(12),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () => Navigator.of(context).pop(choice),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 52),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              child: Row(
                children: [
                  if (choice.icon != null) ...[
                    Icon(choice.icon, size: 20, color: chosen ? Palette.brandText : Palette.muted),
                    const SizedBox(width: 12),
                  ],
                  Expanded(
                    child: Text(
                      choice.label,
                      style: type.body(
                        color: chosen ? Palette.brandText : Palette.ink,
                        weight: chosen ? FontWeight.w600 : FontWeight.w400,
                      ),
                    ),
                  ),
                  if (choice.trailing != null) ...[
                    const SizedBox(width: 8),
                    Text(choice.trailing!, style: type.small()),
                  ],
                  const SizedBox(width: 10),
                  SizedBox(
                    width: 22,
                    child: chosen ? Icon(Icons.check_rounded, size: 22, color: Palette.brandText) : null,
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
