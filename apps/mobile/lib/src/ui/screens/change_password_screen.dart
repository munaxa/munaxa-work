import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../app/app_state.dart';
import '../../auth/identity_client.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';

/// Change my password, on the app's own screen (Identity `account/password`).
///
/// The current password, then the new one twice. When two-step sign-in is on, Identity asks for a
/// code first ("confirm it is you"), as on the web. On success every session of the account ends,
/// this phone's too, so the app returns to sign-in with the new password.
///
/// The passwords live only in this screen's text fields, are cleared after each try, and the
/// screen is kept out of screenshots and the app switcher.
class ChangePasswordScreen extends StatefulWidget {
  const ChangePasswordScreen({super.key});

  @override
  State<ChangePasswordScreen> createState() => _ChangePasswordScreenState();
}

class _ChangePasswordScreenState extends State<ChangePasswordScreen> {
  final _current = TextEditingController();
  final _next = TextEditingController();
  final _repeat = TextEditingController();
  final _code = TextEditingController();
  bool _hidden = true;
  bool _needsCode = false;
  bool _working = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    SecureScreen.set(true);
  }

  @override
  void dispose() {
    SecureScreen.set(false);
    _current.dispose();
    _next.dispose();
    _repeat.dispose();
    _code.dispose();
    super.dispose();
  }

  Future<AccountAnswer> _call(Future<AccountAnswer> Function(IdentityClient identity, String token) call) {
    final session = AppScope.read(context).session;
    return session.withAccessToken((token) => call(session.identity, token));
  }

  Future<void> _save() async {
    final app = AppScope.read(context);
    final s = app.s;
    final current = _current.text;
    final next = _next.text;
    final code = _code.text.replaceAll(RegExp(r'\s'), '');
    if (current.isEmpty || next.isEmpty || (_needsCode && code.isEmpty)) {
      setState(() => _error = s.fillPasswords);
      return;
    }
    if (next != _repeat.text) {
      setState(() => _error = s.passwordsDiffer);
      return;
    }
    if (next == current) {
      setState(() => _error = s.passwordSameAsOld);
      return;
    }
    setState(() {
      _working = true;
      _error = null;
    });
    // The change signs this phone out, and a sign-out drops punches not yet sent: they go first,
    // and the change waits while any cannot.
    if (app.punches.pending.isNotEmpty) await app.punches.flush();
    if (!mounted) return;
    if (app.punches.pending.isNotEmpty) {
      setState(() {
        _working = false;
        _error = s.punchesWaitingFirst;
      });
      return;
    }
    if (_needsCode) {
      final confirmed = await _call(
        (identity, token) => identity.confirmAccount(token, password: current, code: code),
      );
      if (!mounted) return;
      if (!confirmed.ok) return _fail(app, confirmed);
    }
    final answer = await _call(
      (identity, token) => identity.changePassword(token, currentPassword: current, newPassword: next),
    );
    if (!mounted) return;
    if (answer.ok) {
      _clear();
      HapticFeedback.mediumImpact();
      // Identity ended every session of the account, this one too: back to sign-in.
      showToast(context, s.passwordChanged);
      Navigator.of(context).popUntil((route) => route.isFirst);
      await app.signOut();
      return;
    }
    if (answer.error == 'confirm_required') {
      setState(() {
        _working = false;
        _needsCode = true;
        _code.clear();
        _error = null;
      });
      return;
    }
    _fail(app, answer);
  }

  void _fail(AppState app, AccountAnswer answer) {
    HapticFeedback.heavyImpact();
    _code.clear();
    final s = app.s;
    final error = answer.error ?? 'failed';
    if (error == 'invalid_token') {
      app.signOut();
      return;
    }
    setState(() {
      _working = false;
      _error = switch (error) {
        'invalid_credentials' => _needsCode ? s.twoStepError(error) : s.currentPasswordWrong,
        'password_rejected' => s.resetError(error),
        _ => s.twoStepError(error, retryAfterSeconds: answer.retryAfterSeconds),
      };
    });
  }

  void _clear() {
    _current.clear();
    _next.clear();
    _repeat.clear();
    _code.clear();
  }

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;
    InputDecoration password(String label) => InputDecoration(
      labelText: label,
      suffixIcon: IconButton(
        tooltip: _hidden ? s.showPassword : s.hidePassword,
        icon: Icon(_hidden ? Icons.visibility_outlined : Icons.visibility_off_outlined),
        onPressed: () => setState(() => _hidden = !_hidden),
      ),
    );
    return SubPage(
      title: s.changePassword,
      children: [
        Text(s.changePasswordBody, style: type.body(color: Palette.muted)),
        const SizedBox(height: 18),
        AutofillGroup(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              TextField(
                controller: _current,
                obscureText: _hidden,
                autocorrect: false,
                enableSuggestions: false,
                autofillHints: const [AutofillHints.password],
                textInputAction: TextInputAction.next,
                decoration: password(s.currentPassword),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _next,
                obscureText: _hidden,
                autocorrect: false,
                enableSuggestions: false,
                autofillHints: const [AutofillHints.newPassword],
                textInputAction: TextInputAction.next,
                decoration: password(s.newPassword),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _repeat,
                obscureText: _hidden,
                autocorrect: false,
                enableSuggestions: false,
                autofillHints: const [AutofillHints.newPassword],
                textInputAction: _needsCode ? TextInputAction.next : TextInputAction.done,
                onSubmitted: (_) => _needsCode || _working ? null : _save(),
                decoration: password(s.repeatPassword),
              ),
            ],
          ),
        ),
        if (_needsCode) ...[
          const SizedBox(height: 18),
          Text(s.changePasswordCodeBody, style: type.body()),
          const SizedBox(height: 10),
          TextField(
            controller: _code,
            keyboardType: TextInputType.number,
            autofillHints: const [AutofillHints.oneTimeCode],
            maxLength: 6,
            inputFormatters: [FilteringTextInputFormatter.digitsOnly],
            textInputAction: TextInputAction.done,
            onSubmitted: (_) => _working ? null : _save(),
            decoration: InputDecoration(labelText: s.twoStepCode, counterText: ''),
          ),
        ],
        Note(s.passwordRules),
        if (_error != null) ...[const SizedBox(height: 14), ErrorNote(_error!)],
        const SizedBox(height: 20),
        FilledButton(
          onPressed: _working ? null : _save,
          child: _working
              ? const SizedBox(
                  width: 22,
                  height: 22,
                  child: CircularProgressIndicator(strokeWidth: 2.5, color: Palette.onBand),
                )
              : Text(s.changePassword),
        ),
      ],
    );
  }
}
