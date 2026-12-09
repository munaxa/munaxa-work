import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../app/app_state.dart';
import '../../auth/identity_client.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';

enum _Action { turnOn, turnOff, newCodes }

enum _View { loading, status, confirm, setup, codes }

/// Two-step sign-in, on the app's own screen (Identity ADR-0014): the person turns it on or off
/// themselves, and gets new recovery codes. Every change first asks "confirm it is you" (the
/// password, plus a code when two-step is on), as on the web.
///
/// The authenticator secret and the recovery codes are shown once and kept only in this screen's
/// memory; leaving the screen forgets them.
class TwoStepScreen extends StatefulWidget {
  const TwoStepScreen({super.key});

  @override
  State<TwoStepScreen> createState() => _TwoStepScreenState();
}

class _TwoStepScreenState extends State<TwoStepScreen> {
  final _password = TextEditingController();
  final _code = TextEditingController();
  _View _view = _View.loading;
  _Action? _action;
  AccountAnswer? _status;
  bool _working = false;
  bool _hidden = true;
  bool _recovery = false;
  String? _error;
  String? _secret;
  String? _uri;
  List<String> _codes = const [];

  @override
  void initState() {
    super.initState();
    // The authenticator secret and the recovery codes stay out of screenshots and the app switcher.
    SecureScreen.set(true);
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void dispose() {
    SecureScreen.set(false);
    _password.dispose();
    _code.dispose();
    super.dispose();
  }

  AppState get _app => AppScope.of(context);

  bool get _enabled => _status?.flag('enabled') ?? false;

  Future<AccountAnswer> _call(Future<AccountAnswer> Function(IdentityClient identity, String token) call) {
    final session = _app.session;
    return session.withAccessToken((token) => call(session.identity, token));
  }

  Future<void> _load({String? notice}) async {
    setState(() {
      _view = _View.loading;
      _error = null;
    });
    final answer = await _call((identity, token) => identity.twoStepStatus(token));
    if (!mounted) return;
    setState(() {
      _status = answer;
      _view = _View.status;
      if (!answer.ok) _error = _app.s.twoStepError(answer.error ?? 'failed');
    });
    if (notice != null && mounted) showToast(context, notice);
  }

  /// Starts [action]: straight away when the person confirmed it is them a moment ago, otherwise
  /// after the confirmation.
  Future<void> _start(_Action action) async {
    _action = action;
    _password.clear();
    _code.clear();
    _recovery = false;
    if (_status?.flag('confirmed') ?? false) {
      await _carryOut();
    } else {
      setState(() {
        _error = null;
        _view = _View.confirm;
      });
    }
  }

  Future<void> _confirm() async {
    final password = _password.text;
    final code = _code.text.trim();
    if (password.isEmpty || (_enabled && code.isEmpty)) return;
    await _busy(() async {
      final answer = await _call(
        (identity, token) => identity.confirmAccount(
          token,
          password: password,
          code: _enabled && !_recovery ? code : null,
          recoveryCode: _enabled && _recovery ? code : null,
        ),
      );
      if (!mounted) return;
      _password.clear();
      _code.clear();
      if (!answer.ok) {
        HapticFeedback.heavyImpact();
        setState(
          () => _error = _app.s.twoStepError(
            answer.error ?? 'failed',
            retryAfterSeconds: answer.retryAfterSeconds,
          ),
        );
        return;
      }
      await _carryOut();
    });
  }

  Future<void> _carryOut() async {
    final s = _app.s;
    switch (_action) {
      case _Action.turnOn:
        final answer = await _call((identity, token) => identity.startTwoStep(token));
        if (!mounted) return;
        final secret = answer.text('secret');
        if (answer.ok && secret != null) {
          setState(() {
            _secret = secret;
            _uri = answer.text('uri');
            _error = null;
            _view = _View.setup;
          });
        } else {
          _refused(answer);
        }
      case _Action.turnOff:
        final answer = await _call((identity, token) => identity.turnOffTwoStep(token));
        if (!mounted) return;
        if (answer.ok) {
          await _load(notice: s.twoStepNowOff);
        } else {
          _refused(answer);
        }
      case _Action.newCodes:
        final answer = await _call((identity, token) => identity.newRecoveryCodes(token));
        if (!mounted) return;
        if (answer.ok) {
          _showCodes(answer.texts('recovery_codes'));
        } else {
          _refused(answer);
        }
      case null:
        return;
    }
  }

  Future<void> _confirmSetup() async {
    final code = _code.text.trim();
    if (code.length != 6) return;
    await _busy(() async {
      final answer = await _call((identity, token) => identity.confirmTwoStep(token, code));
      if (!mounted) return;
      _code.clear();
      if (answer.ok) {
        _secret = null;
        _uri = null;
        _showCodes(answer.texts('recovery_codes'));
        showToast(context, _app.s.twoStepNowOn);
      } else if (answer.error == 'invalid_code') {
        HapticFeedback.heavyImpact();
        setState(() => _error = _app.s.twoStepError('invalid_code'));
      } else {
        _refused(answer);
      }
    });
  }

  void _showCodes(List<String> codes) => setState(() {
    _codes = codes;
    _error = null;
    _view = _View.codes;
  });

  /// "Confirm again" goes back to the confirmation; anything else is shown on the status view.
  void _refused(AccountAnswer answer) {
    final message = _app.s.twoStepError(
      answer.error ?? 'failed',
      retryAfterSeconds: answer.retryAfterSeconds,
    );
    setState(() {
      _error = message;
      _secret = null;
      _uri = null;
      if (answer.error == 'confirm_required') {
        _status = AccountAnswer(200, {...?_status?.body, 'confirmed': false});
        _view = _View.confirm;
      } else {
        _view = _View.status;
      }
    });
  }

  Future<void> _busy(Future<void> Function() work) async {
    if (_working) return;
    setState(() {
      _working = true;
      _error = null;
    });
    try {
      await work();
    } finally {
      if (mounted) setState(() => _working = false);
    }
  }

  Future<void> _askTurnOff() async {
    final s = _app.s;
    final yes = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        content: Text(s.turnOffQuestion),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(s.cancel)),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            style: TextButton.styleFrom(foregroundColor: Palette.danger),
            child: Text(s.turnOff),
          ),
        ],
      ),
    );
    if (yes == true && mounted) await _start(_Action.turnOff);
  }

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    return Scaffold(
      appBar: AppBar(title: Text(s.twoStepSettings, style: app.type.heading())),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            switch (_view) {
              _View.loading => const Padding(
                padding: EdgeInsets.all(32),
                child: Center(child: CircularProgressIndicator()),
              ),
              _View.status => _statusView(app),
              _View.confirm => _confirmView(app),
              _View.setup => _setupView(app),
              _View.codes => _codesView(app),
            },
            if (_error != null) ...[const SizedBox(height: 12), ErrorNote(_error!)],
          ],
        ),
      ),
    );
  }

  Widget _statusView(AppState app) {
    final s = app.s;
    final type = app.type;
    final status = _status;
    if (status == null || !status.ok) {
      return OutlinedButton(onPressed: _load, child: Text(s.tryAgain));
    }
    if (!status.flag('available')) return CardBox(child: Text(s.twoStepUnavailable, style: type.body()));
    final left = status.number('recovery_codes_left');
    final required = status.flag('required');
    return CardBox(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SideBySide(
            main: Text(s.twoStepSettings, style: type.strong()),
            trailing: Text(
              _enabled ? s.twoStepIsOn : s.twoStepIsOff,
              style: type.strong(color: _enabled ? Palette.brand : Palette.muted),
            ),
          ),
          const SizedBox(height: 8),
          Text(s.twoStepIntro, style: type.small()),
          if (_enabled && left != null) ...[
            const SizedBox(height: 8),
            Text(s.twoStepCodesLeft(left), style: type.body()),
          ],
          if (_enabled && required) ...[
            const SizedBox(height: 8),
            Text(s.twoStepRequired, style: type.small()),
          ],
          const SizedBox(height: 16),
          if (!_enabled)
            FilledButton(
              onPressed: _working ? null : () => _start(_Action.turnOn),
              child: Text(s.turnOnTwoStep),
            ),
          if (_enabled) ...[
            OutlinedButton(
              onPressed: _working ? null : () => _start(_Action.newCodes),
              child: Text(s.getNewRecoveryCodes),
            ),
            if (!required) ...[
              const SizedBox(height: 8),
              OutlinedButton(
                onPressed: _working ? null : _askTurnOff,
                style: OutlinedButton.styleFrom(foregroundColor: Palette.danger),
                child: Text(s.turnOffTwoStep),
              ),
            ],
          ],
        ],
      ),
    );
  }

  Widget _confirmView(AppState app) {
    final s = app.s;
    final type = app.type;
    final hasPassword = _status?.flag('has_password') ?? true;
    if (!hasPassword) {
      return CardBox(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(s.confirmItsYou, style: type.heading()),
            const SizedBox(height: 8),
            Text(s.confirmBySigningIn, style: type.body()),
            const SizedBox(height: 16),
            OutlinedButton(onPressed: () => setState(() => _view = _View.status), child: Text(s.back)),
          ],
        ),
      );
    }
    return CardBox(
      child: AutofillGroup(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(s.confirmItsYou, style: type.heading()),
            const SizedBox(height: 8),
            Text(
              _enabled ? s.confirmPasswordAndCodeBody : s.confirmPasswordBody,
              style: type.body(color: Palette.muted),
            ),
            const SizedBox(height: 16),
            TextField(
              key: const ValueKey('confirm-password'),
              controller: _password,
              enabled: !_working,
              obscureText: _hidden,
              autocorrect: false,
              enableSuggestions: false,
              textDirection: TextDirection.ltr,
              autofillHints: const [AutofillHints.password],
              style: type.body(),
              decoration: InputDecoration(
                labelText: s.password,
                prefixIcon: const Icon(Icons.lock_outline),
                suffixIcon: IconButton(
                  tooltip: _hidden ? s.showPassword : s.hidePassword,
                  icon: Icon(_hidden ? Icons.visibility_outlined : Icons.visibility_off_outlined),
                  onPressed: () => setState(() => _hidden = !_hidden),
                ),
              ),
              onSubmitted: (_) => _enabled ? null : _confirm(),
            ),
            if (_enabled) ...[
              const SizedBox(height: 12),
              TextField(
                key: ValueKey('confirm-code-$_recovery'),
                controller: _code,
                enabled: !_working,
                textDirection: TextDirection.ltr,
                keyboardType: _recovery ? TextInputType.visiblePassword : TextInputType.number,
                autofillHints: _recovery ? null : const [AutofillHints.oneTimeCode],
                inputFormatters: _recovery
                    ? [LengthLimitingTextInputFormatter(40)]
                    : [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
                autocorrect: false,
                enableSuggestions: false,
                style: type.body(),
                decoration: InputDecoration(labelText: _recovery ? s.recoveryCode : s.twoStepCode),
                onSubmitted: (_) => _confirm(),
              ),
              TextButton(
                onPressed: _working
                    ? null
                    : () => setState(() {
                        _recovery = !_recovery;
                        _code.clear();
                      }),
                style: TextButton.styleFrom(foregroundColor: Palette.brandText),
                child: Text(_recovery ? s.useAuthenticator : s.useRecoveryCode),
              ),
            ],
            const SizedBox(height: 12),
            FilledButton(onPressed: _working ? null : _confirm, child: Text(s.verify)),
            TextButton(
              onPressed: _working ? null : () => setState(() => _view = _View.status),
              child: Text(s.cancel),
            ),
          ],
        ),
      ),
    );
  }

  Widget _setupView(AppState app) {
    final s = app.s;
    final type = app.type;
    final secret = _secret ?? '';
    final uri = _uri;
    return CardBox(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(s.turnOnTwoStep, style: type.heading()),
          const SizedBox(height: 8),
          Text(s.setupScanBody, style: type.body(color: Palette.muted)),
          const SizedBox(height: 12),
          if (uri != null)
            FilledButton.icon(
              onPressed: () async {
                final opened = await launchUrl(Uri.parse(uri), mode: LaunchMode.externalApplication);
                if (!opened && mounted) showToast(context, s.setupScanBody);
              },
              icon: const Icon(Icons.open_in_new, size: 18),
              label: Text(s.openInAuthenticator),
            ),
          const SizedBox(height: 12),
          SelectableText(
            _grouped(secret),
            textAlign: TextAlign.center,
            textDirection: TextDirection.ltr,
            style: type.figure(size: 18).copyWith(letterSpacing: 2),
          ),
          TextButton.icon(
            onPressed: () async {
              await _copySecret(secret);
              if (mounted) showToast(context, s.keyCopied);
            },
            icon: const Icon(Icons.copy, size: 18),
            label: Text(s.copyKey),
          ),
          const SizedBox(height: 8),
          Text(s.setupCodeBody, style: type.body()),
          const SizedBox(height: 12),
          TextField(
            key: const ValueKey('setup-code'),
            controller: _code,
            enabled: !_working,
            textAlign: TextAlign.center,
            textDirection: TextDirection.ltr,
            keyboardType: TextInputType.number,
            autofillHints: const [AutofillHints.oneTimeCode],
            inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
            style: type.figure(size: 24).copyWith(letterSpacing: 8),
            decoration: InputDecoration(
              labelText: s.twoStepCode,
              floatingLabelAlignment: FloatingLabelAlignment.center,
            ),
            onChanged: (value) {
              if (value.length == 6) _confirmSetup();
            },
          ),
          const SizedBox(height: 12),
          FilledButton(onPressed: _working ? null : _confirmSetup, child: Text(s.verify)),
          TextButton(onPressed: _working ? null : () => _load(), child: Text(s.cancel)),
        ],
      ),
    );
  }

  Widget _codesView(AppState app) {
    final s = app.s;
    final type = app.type;
    return CardBox(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(s.recoveryCodesTitle, style: type.heading()),
          const SizedBox(height: 8),
          Text(s.recoveryCodesBody, style: type.body(color: Palette.muted)),
          const SizedBox(height: 12),
          for (final code in _codes)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 2),
              child: SelectableText(
                code,
                textAlign: TextAlign.center,
                textDirection: TextDirection.ltr,
                style: type.figure(size: 16),
              ),
            ),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: () async {
              await _copySecret(_codes.join('\n'));
              if (mounted) showToast(context, s.codesCopied);
            },
            icon: const Icon(Icons.copy, size: 18),
            label: Text(s.copyCodes),
          ),
          const SizedBox(height: 8),
          FilledButton(
            onPressed: () {
              setState(() => _codes = const []);
              _load();
            },
            child: Text(s.done),
          ),
        ],
      ),
    );
  }

  /// Copies a secret, and takes it off the clipboard a minute later if it is still there, so other
  /// apps and synced devices do not keep it (security review L4).
  static Future<void> _copySecret(String text) async {
    await Clipboard.setData(ClipboardData(text: text));
    unawaited(
      Future<void>.delayed(const Duration(seconds: 60), () async {
        final now = await Clipboard.getData(Clipboard.kTextPlain);
        if (now?.text == text) await Clipboard.setData(const ClipboardData(text: ''));
      }),
    );
  }

  static String _grouped(String secret) {
    final buffer = StringBuffer();
    for (var i = 0; i < secret.length; i++) {
      if (i > 0 && i % 4 == 0) buffer.write(' ');
      buffer.write(secret[i]);
    }
    return buffer.toString();
  }
}
