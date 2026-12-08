import 'package:flutter_test/flutter_test.dart';
import 'package:munaxa_work/src/l10n/strings.dart';
import 'package:munaxa_work/src/ui/screens/me_screen.dart';

void main() {
  test('the delete-account link opens the munaxa.com page, Arabic readers at its Arabic part', () {
    expect(deleteAccountPage('en').toString(), 'https://www.munaxa.com/delete-account');
    expect(deleteAccountPage('ar').toString(), 'https://www.munaxa.com/delete-account#arabic');
  });

  test('"Munaxa" stays in Latin letters in the Arabic wording', () {
    expect(S.ar.deleteAccountUnavailable, contains('www.munaxa.com/delete-account'));
    expect(S.ar.deleteAccount, isNot(contains('مناكسا')));
  });
}
