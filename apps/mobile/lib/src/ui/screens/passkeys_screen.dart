import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../app/app_state.dart';
import '../../auth/identity_client.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';

/// The Munaxa passkeys page in the browser (Identity sends it on to its own address). An iPhone
/// adds and removes passkeys there, because the app cannot ask iOS for one without an Apple
/// developer account (see `PasskeyDevice`).
Uri passkeysPage(AppState app) => app.config.workOrigin.replace(
  path: '/api/auth/passkeys',
  queryParameters: {'lang': app.language, 'product': 'work'},
);

/// Adds a passkey on this phone: Identity's options to Credential Manager, the signed answer back.
/// Answers `null` when added, otherwise the error code (see passkeyError in the strings). Identity answers
/// `confirm_required` when the last sign-in or "Confirm it's you" was more than a few minutes ago.
Future<String?> addPasskeyOnThisPhone(AppState app) async {
  final session = app.session;
  final started = await session.withAccessToken((token) => session.identity.newPasskeyOptions(token));
  final handle = started.text('handle');
  final options = started.body['options'];
  if (!started.ok || handle == null || options is! Map) return started.error ?? 'failed';
  final signed = await session.passkeys.create(jsonEncode(options));
  final json = signed.json;
  if (json == null) return 'passkey_${signed.error ?? 'failed'}';
  final Object? credential;
  try {
    credential = jsonDecode(json);
  } on FormatException {
    return 'passkey_failed';
  }
  if (credential is! Map<String, Object?>) return 'passkey_failed';
  // A promoted local does not stay promoted inside the closure below.
  final Map<String, Object?> signedCredential = credential;
  final added = await session.withAccessToken(
    (token) => session.identity.addPasskey(token, handle: handle, credential: signedCredential),
  );
  return added.ok ? null : (added.error ?? 'failed');
}

/// My passkeys (Identity ADR-0018), on Android: the list, "Add a passkey", and Remove with a
/// confirmation. Adding or removing more than a few minutes after signing in first asks
/// "Confirm it is you" (the password, plus a code when two-step is on), as on the web.
class PasskeysScreen extends StatefulWidget {
  const PasskeysScreen({super.key});

  @override
  State<PasskeysScreen> createState() => _PasskeysScreenState();
}

class _Passkey {
  const _Passkey({required this.id, required this.name, this.createdAt, this.lastUsedAt, this.synced = false});

  final String id;
  final String name;
  final DateTime? createdAt;
  final DateTime? lastUsedAt;
  final bool synced;

  static List<_Passkey> list(Object? value) => [
    if (value is List)
      for (final item in value.whereType<Map<String, Object?>>())
        if (item['id'] is String && item['name'] is String)
          _Passkey(
            id: item['id'] as String,
            name: item['name'] as String,
            createdAt: DateTime.tryParse(item['created_at'] is String ? item['created_at'] as String : ''),
            lastUsedAt: DateTime.tryParse(item['last_used_at'] is String ? item['last_used_at'] as String : ''),
            synced: item['synced'] == true,
          ),
  ];
}

class _PasskeysScreenState extends State<PasskeysScreen> {
  final _password = TextEditingController();
  final _code = TextEditingController();
  List<_Passkey>? _passkeys;
  bool _confirmed = false;
  bool _passwordOff = false;
  bool _twoStepOn = false;
  String? _error;
  bool _working = false;

  /// What waits for "Confirm it is you": adding, or removing this passkey.
  Future<void> Function()? _pending;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void dispose() {
    _password.dispose();
    _code.dispose();
    super.dispose();
  }

  AppState get _app => AppScope.of(context);

  Future<AccountAnswer> _call(Future<AccountAnswer> Function(IdentityClient identity, String token) call) {
    final session = _app.session;
    return session.withAccessToken((token) => call(session.identity, token));
  }

  Future<void> _load() async {
    final app = _app;
    final results = await Future.wait([
      _call((identity, token) => identity.passkeys(token)),
      _call((identity, token) => identity.twoStepStatus(token)),
    ]);
    final answer = results[0];
    if (!mounted) return;
    if (answer.error == 'invalid_token') return app.signOut();
    setState(() {
      _passkeys = answer.ok ? _Passkey.list(answer.body['passkeys']) : null;
      _confirmed = answer.flag('confirmed');
      _passwordOff = answer.flag('password_off');
      _twoStepOn = results[1].flag('enabled');
      _error = answer.ok ? null : app.s.passkeyError(answer.error ?? 'failed');
    });
  }

  /// Runs [work] now when Identity still counts the last sign-in as recent; otherwise after
  /// "Confirm it is you".
  Future<void> _guarded(Future<void> Function() work) async {
    if (_confirmed) return work();
    _password.clear();
    _code.clear();
    setState(() {
      _error = null;
      _pending = work;
    });
  }

  Future<void> _confirm() async {
    final password = _password.text;
    final code = _code.text.trim();
    if (password.isEmpty || (_twoStepOn && code.isEmpty)) return;
    setState(() => _working = true);
    final answer = await _call(
      (identity, token) => identity.confirmAccount(token, password: password, code: _twoStepOn ? code : null),
    );
    if (!mounted) return;
    _password.clear();
    _code.clear();
    setState(() => _working = false);
    if (!answer.ok) {
      HapticFeedback.heavyImpact();
      setState(
        () => _error = _app.s.twoStepError(answer.error ?? 'failed', retryAfterSeconds: answer.retryAfterSeconds),
      );
      return;
    }
    final work = _pending;
    setState(() {
      _confirmed = true;
      _pending = null;
      _error = null;
    });
    if (work != null) await work();
  }

  Future<void> _add() async {
    final s = _app.s;
    setState(() => _working = true);
    final error = await addPasskeyOnThisPhone(_app);
    if (!mounted) return;
    setState(() => _working = false);
    if (error == 'confirm_required') {
      setState(() => _confirmed = false);
      return _guarded(_add);
    }
    if (error == 'passkey_cancelled') return;
    if (error != null) {
      showToast(context, s.passkeyError(error));
      return;
    }
    HapticFeedback.mediumImpact();
    showToast(context, s.passkeyAdded);
    await _load();
  }

  Future<void> _askRemove(_Passkey passkey) async {
    final app = _app;
    final s = app.s;
    final sure = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        content: Text(s.removePasskeyQuestion(passkey.name), style: app.type.body()),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(false), child: Text(s.cancel)),
          TextButton(
            onPressed: () => Navigator.of(context).pop(true),
            style: TextButton.styleFrom(foregroundColor: Palette.danger),
            child: Text(s.removePasskey),
          ),
        ],
      ),
    );
    if (sure != true || !mounted) return;
    await _guarded(() => _remove(passkey));
  }

  Future<void> _remove(_Passkey passkey) async {
    final s = _app.s;
    setState(() => _working = true);
    final answer = await _call((identity, token) => identity.removePasskey(token, passkey.id));
    if (!mounted) return;
    setState(() => _working = false);
    if (answer.error == 'confirm_required') {
      setState(() => _confirmed = false);
      return _guarded(() => _remove(passkey));
    }
    if (!answer.ok) {
      showToast(context, s.passkeyError(answer.error ?? 'failed'));
      return;
    }
    HapticFeedback.mediumImpact();
    showToast(context, s.passkeyRemoved);
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;
    final f = app.formats;
    final passkeys = _passkeys;
    if (_pending != null) {
      return SubPage(
        title: s.confirmItsYou,
        children: [
          if (_passwordOff)
            Note(s.confirmForPasskeys)
          else ...[
            Text(_twoStepOn ? s.confirmPasswordAndCodeBody : s.confirmPasswordBody, style: type.body()),
            const SizedBox(height: 12),
            TextField(
              controller: _password,
              obscureText: true,
              enabled: !_working,
              autofillHints: const [AutofillHints.password],
              textDirection: TextDirection.ltr,
              decoration: InputDecoration(labelText: s.password, prefixIcon: const Icon(Icons.lock_outline)),
              onSubmitted: (_) => _twoStepOn ? null : _confirm(),
            ),
            if (_twoStepOn) ...[
              const SizedBox(height: 12),
              TextField(
                controller: _code,
                enabled: !_working,
                keyboardType: TextInputType.number,
                autofillHints: const [AutofillHints.oneTimeCode],
                textDirection: TextDirection.ltr,
                inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
                decoration: InputDecoration(labelText: s.twoStepCode, prefixIcon: const Icon(Icons.pin_outlined)),
                onSubmitted: (_) => _confirm(),
              ),
            ],
            if (_error != null) ...[const SizedBox(height: 12), ErrorNote(_error!)],
            const SizedBox(height: 16),
            FilledButton(onPressed: _working ? null : _confirm, child: Text(s.verify)),
          ],
          TextButton(onPressed: _working ? null : () => setState(() => _pending = null), child: Text(s.cancel)),
        ],
      );
    }
    return SubPage(
      title: s.passkeys,
      onRefresh: _load,
      children: [
        Text(s.passkeysIntro, style: type.body()),
        const SizedBox(height: 16),
        if (passkeys == null && _error == null) const Skeleton(blocks: [72]),
        if (passkeys == null && _error != null) StatusPanel(message: _error, onRetry: _load),
        if (passkeys != null) ...[
          if (passkeys.isEmpty)
            Note(s.noPasskeys, icon: Icons.key_outlined)
          else
            CardBox(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
              child: Column(
                children: [
                  for (final (i, passkey) in passkeys.indexed) ...[
                    if (i > 0) Divider(height: 1, color: Palette.hairline),
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Icon(Icons.key_outlined, color: Palette.brand),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(passkey.name, style: type.strong()),
                                if (passkey.createdAt != null)
                                  Text(s.passkeyAddedOn(f.shortDay(passkey.createdAt!)), style: type.small()),
                                if (passkey.lastUsedAt != null)
                                  Text(s.passkeyUsedOn(f.shortDay(passkey.lastUsedAt!)), style: type.small()),
                                if (passkey.synced) ...[
                                  const SizedBox(height: 4),
                                  Pill(s.passkeySynced, tone: PillTone.info),
                                ],
                              ],
                            ),
                          ),
                          OnlineOnly(
                            child: TextButton(
                              onPressed: _working ? null : () => _askRemove(passkey),
                              style: TextButton.styleFrom(foregroundColor: Palette.danger),
                              child: Text(s.removePasskey),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ],
              ),
            ),
          const SizedBox(height: 16),
          OnlineOnly(
            child: FilledButton.icon(
              onPressed: _working ? null : () => _guarded(_add),
              icon: const Icon(Icons.add),
              label: Text(s.addPasskey),
            ),
          ),
          if (_passwordOff) Note(s.passwordOffNote, icon: Icons.verified_user_outlined),
        ],
      ],
    );
  }
}

/// The iPhone's row target: the passkeys page in the browser.
Future<void> openPasskeysPage(BuildContext context, AppState app) async {
  final opened = await launchUrl(passkeysPage(app), mode: LaunchMode.externalApplication);
  if (!opened && context.mounted) showToast(context, app.s.passkeyError('failed'));
}
