import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../api/work_api.dart';
import '../../app/app_state.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';
import '../widgets/request_timeline.dart';
import 'ask_letter_sheet.dart';

/// My letters: the ones I asked for and where each stands, and "Ask for a letter".
///
/// An issued letter shows its reference number, which is what HR and a bank quote; the signed
/// letter itself comes from HR.
class MyLettersScreen extends StatelessWidget {
  const MyLettersScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    return Loader<OwnLetters>(
      load: () => app.api.get('/me/letters', OwnLetters.from),
      builder: (context, result, reload) => SubPage(
        title: s.myLetters,
        onRefresh: reload,
        children: switch (result) {
          null => [const Skeleton()],
          ApiOk(:final value) when !value.linked => [StatusPanel(message: s.notLinked)],
          ApiOk(:final value) => _content(context, app, value, reload),
          _ => [StatusPanel(message: problemText(app, result), onRetry: reload)],
        },
      ),
    );
  }

  List<Widget> _content(
    BuildContext context,
    AppState app,
    OwnLetters letters,
    Future<void> Function() reload,
  ) {
    final s = app.s;
    final type = app.type;
    return [
      FilledButton.icon(
        onPressed: letters.types.isEmpty
            ? null
            : () async {
                final sent = await showAskLetterSheet(context, types: letters.types);
                if (sent == true) await reload();
              },
        icon: const Icon(Icons.add),
        label: Text(s.askForLetter),
      ),
      if (letters.types.isEmpty) Note(s.noLetterTypes),
      SectionTitle(s.myLetterRequests),
      if (letters.requests.isEmpty)
        StatusPanel(message: s.noLettersYet, icon: Icons.description_outlined)
      else
        CardBox(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
          child: Column(
            children: [
              for (final (i, letter) in letters.requests.indexed) ...[
                if (i > 0) const Divider(height: 1, color: Palette.hairline),
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  child: SideBySide(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    main: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(letter.name.inLanguage(app.language) ?? s.letter, style: type.strong()),
                        if (letter.purpose != null) Text(letter.purpose!, style: type.small()),
                        Text(
                          [
                            if (letter.requestedAt != null)
                              s.askedOn(app.formats.shortDay(letter.requestedAt!)),
                            letter.locale == 'ar' ? 'العربية' : 'English',
                          ].join(' · '),
                          style: type.tiny(),
                        ),
                        if (letter.ready && letter.referenceNumber != null) ...[
                          const SizedBox(height: 6),
                          Text(
                            s.reference(letter.referenceNumber!),
                            style: type.small(color: Palette.okInk, weight: FontWeight.w600),
                          ),
                          if (letter.issuedAt != null)
                            Text(s.issuedOn(app.formats.shortDay(letter.issuedAt!)), style: type.tiny()),
                        ],
                      ],
                    ),
                    trailing: letterStatePill(app, letter),
                  ),
                ),
              ],
            ],
          ),
        ),
      Note(s.lettersFromHr),
    ];
  }
}
