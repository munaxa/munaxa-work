import 'package:flutter_test/flutter_test.dart';
import 'package:munaxa_work/src/auth/fresh_install.dart';
import 'package:munaxa_work/src/auth/token_store.dart';

class _Marker implements InstallMarker {
  _Marker(this.isSet);

  bool isSet;

  @override
  Future<bool> present() async => isSet;

  @override
  Future<void> set() async => isSet = true;
}

MemoryTokenStore _signedIn() {
  final store = MemoryTokenStore();
  store.session = const StoredSession(
    refreshToken: 'rt-1',
    organization: 'munaxa-group',
  );
  store.preferences['app-lock'] = 'on';
  return store;
}

void main() {
  group('a fresh install (owner, 13 Dec 2026)', () {
    test(
      'on an iPhone, a new install forgets the session an earlier install left in the Keychain',
      () async {
        final store = _signedIn();
        final marker = _Marker(false);
        await forgetEarlierInstall(store, marker: marker, isIPhone: true);
        expect(store.session, isNull);
        expect(store.preferences, isEmpty);
        expect(marker.isSet, isTrue);
      },
    );

    test('on an iPhone, the earlier install\'s session is also signed out at Identity', () async {
      final store = _signedIn();
      StoredSession? ended;
      await forgetEarlierInstall(
        store,
        marker: _Marker(false),
        isIPhone: true,
        endAtIdentity: (earlier) async => ended = earlier,
      );
      expect(ended?.refreshToken, 'rt-1');
      expect(ended?.organization, 'munaxa-group');
    });

    test(
      'on an iPhone, every later start keeps the person signed in',
      () async {
        final store = _signedIn();
        await forgetEarlierInstall(
          store,
          marker: _Marker(true),
          isIPhone: true,
        );
        expect(store.session?.refreshToken, 'rt-1');
      },
    );

    test(
      'on Android nothing is forgotten: the phone already deletes it with the app',
      () async {
        final store = _signedIn();
        final marker = _Marker(false);
        await forgetEarlierInstall(store, marker: marker, isIPhone: false);
        expect(store.session?.refreshToken, 'rt-1');
        expect(marker.isSet, isFalse);
      },
    );
  });
}
