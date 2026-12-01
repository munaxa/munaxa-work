import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../app/app_state.dart';
import '../../auth/identity_client.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';

enum _Stage { email, code, password, done }

/// "Forgot your password?" on the app's own screens (Identity ADR-0014): the work email, the
/// 8-digit code Identity emails, then the new password. Nothing opens in the browser.
///
/// The reset token Identity gives for a right code lives only in this screen's memory, and the new
/// password is sent once and never kept.
class ForgotPasswordScreen extends StatefulWidget {
  const ForgotPasswordScreen({super.key, this.email = ''});

  final String email;

  @override
  State<ForgotPasswordScreen> createState() => _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends State<ForgotPasswordScreen> {
  late final _email = TextEditingController(text: widget.email);
  final _code = TextEditingController();
  final _password = TextEditingController();
  final _repeat = TextEditingController();
  _Stage _stage = _Stage.email;
  bool _working = false;
  bool _hidden = true;
  String? _error;
  String? _resetToken;
  String? _organization;

  @override
  void dispose() {
    _email.dispose();
    _code.dispose();
    _password.dispose();
    _repeat.dispose();
    super.dispose();
  }

  Future<void> _run(Future<void> Function(IdentityClient identity) step) async {
    if (_working) return;
    setState(() {
      _working = true;
      _error = null;
    });
    try {
      await step(AppScope.of(context).session.identity);
    } finally {
      if (mounted) setState(() => _working = false);
    }
  }

  String _message(AccountAnswer answer) => AppScope.of(
    context,
  ).s.resetError(answer.error ?? 'failed', retryAfterSeconds: answer.retryAfterSeconds);

  Future<void> _sendCode() async {
    final email = _email.text.trim();
    if (email.isEmpty || !email.contains('@')) {
      setState(() => _error = AppScope.of(context).s.resetEmailBody);
      return;
    }
    final language = AppScope.of(context).language;
    await _run((identity) async {
      final answer = await identity.requestPasswordReset(email, language: language);
      if (!mounted) return;
      if (answer.ok) {
        _code.clear();
        setState(() => _stage = _Stage.code);
      } else {
        setState(() => _error = _message(answer));
      }
    });
  }

  Future<void> _checkCode() async {
    final code = _code.text.replaceAll(RegExp(r'\s'), '');
    if (code.length != 8) return;
    await _run((identity) async {
      final answer = await identity.redeemResetCode(_email.text, code);
      if (!mounted) return;
      final token = answer.text('reset_token');
      final organization = answer.text('organization');
      if (answer.ok && token != null && organization != null) {
        _resetToken = token;
        _organization = organization;
        _code.clear();
        setState(() => _stage = _Stage.password);
      } else {
        _code.clear();
        HapticFeedback.heavyImpact();
        setState(() => _error = _message(answer));
      }
    });
  }

  Future<void> _savePassword() async {
    final s = AppScope.of(context).s;
    final password = _password.text;
    if (password.isEmpty) return;
    if (password != _repeat.text) {
      setState(() => _error = s.passwordsDiffer);
      return;
    }
    final token = _resetToken;
    final organization = _organization;
    if (token == null || organization == null) return;
    await _run((identity) async {
      final answer = await identity.setNewPassword(
        organization: organization,
        resetToken: token,
        password: password,
      );
      if (!mounted) return;
      if (answer.ok) {
        _resetToken = null;
        _password.clear();
        _repeat.clear();
        setState(() => _stage = _Stage.done);
        return;
      }
      if (answer.error == 'expired') {
        // The token is spent or ended: start again from the email.
        _resetToken = null;
        _password.clear();
        _repeat.clear();
        _stage = _Stage.email;
      }
      setState(() => _error = _message(answer));
    });
  }

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;
    return Scaffold(
      backgroundColor: Palette.band,
      appBar: AppBar(
        backgroundColor: Palette.band,
        foregroundColor: Palette.onBand,
        elevation: 0,
        leading: IconButton(
          tooltip: s.back,
          icon: const BackButtonIcon(),
          onPressed: () => Navigator.of(context).pop(),
        ),
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
          children: [
            Text(s.resetTitle, style: type.title(color: Palette.onBand)),
            const SizedBox(height: 20),
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(color: Palette.card, borderRadius: BorderRadius.circular(24)),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  ...switch (_stage) {
                    _Stage.email => _emailStep(app),
                    _Stage.code => _codeStep(app),
                    _Stage.password => _passwordStep(app),
                    _Stage.done => _doneStep(app),
                  },
                  if (_error != null) ...[const SizedBox(height: 12), ErrorNote(_error!)],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  List<Widget> _emailStep(AppState app) {
    final s = app.s;
    final type = app.type;
    return [
      Text(s.resetEmailBody, style: type.body(color: Palette.muted)),
      const SizedBox(height: 16),
      TextField(
        key: const ValueKey('reset-email'),
        controller: _email,
        enabled: !_working,
        keyboardType: TextInputType.emailAddress,
        autocorrect: false,
        enableSuggestions: false,
        textDirection: TextDirection.ltr,
        autofillHints: const [AutofillHints.email],
        style: type.body(),
        decoration: InputDecoration(labelText: s.email, prefixIcon: const Icon(Icons.mail_outline)),
        onSubmitted: (_) => _sendCode(),
      ),
      const SizedBox(height: 16),
      FilledButton(
        onPressed: _working ? null : _sendCode,
        child: _working ? const _Spinner() : Text(s.sendCode),
      ),
    ];
  }

  List<Widget> _codeStep(AppState app) {
    final s = app.s;
    final type = app.type;
    return [
      Text(s.resetCodeBody(_email.text.trim()), style: type.body(color: Palette.muted)),
      const SizedBox(height: 16),
      TextField(
        key: const ValueKey('reset-code'),
        controller: _code,
        autofocus: true,
        enabled: !_working,
        textAlign: TextAlign.center,
        textDirection: TextDirection.ltr,
        keyboardType: TextInputType.number,
        autofillHints: const [AutofillHints.oneTimeCode],
        inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(8)],
        style: type.figure(size: 24).copyWith(letterSpacing: 6),
        decoration: InputDecoration(
          labelText: s.resetCode,
          floatingLabelAlignment: FloatingLabelAlignment.center,
        ),
        onChanged: (value) {
          if (value.length == 8) _checkCode();
        },
        onSubmitted: (_) => _checkCode(),
      ),
      const SizedBox(height: 16),
      FilledButton(
        onPressed: _working ? null : _checkCode,
        child: _working ? const _Spinner() : Text(s.verify),
      ),
      TextButton(
        onPressed: _working ? null : _sendCode,
        style: TextButton.styleFrom(foregroundColor: Palette.brand),
        child: Text(s.sendAnotherCode),
      ),
    ];
  }

  List<Widget> _passwordStep(AppState app) {
    final s = app.s;
    final type = app.type;
    InputDecoration decoration(String label) => InputDecoration(
      labelText: label,
      prefixIcon: const Icon(Icons.lock_outline),
      suffixIcon: IconButton(
        tooltip: _hidden ? s.showPassword : s.hidePassword,
        icon: Icon(_hidden ? Icons.visibility_outlined : Icons.visibility_off_outlined),
        onPressed: () => setState(() => _hidden = !_hidden),
      ),
    );
    return [
      Text(s.newPasswordBody, style: type.body(color: Palette.muted)),
      const SizedBox(height: 16),
      AutofillGroup(
        child: Column(
          children: [
            TextField(
              key: const ValueKey('new-password'),
              controller: _password,
              enabled: !_working,
              obscureText: _hidden,
              autocorrect: false,
              enableSuggestions: false,
              textDirection: TextDirection.ltr,
              autofillHints: const [AutofillHints.newPassword],
              style: type.body(),
              decoration: decoration(s.newPassword),
            ),
            const SizedBox(height: 12),
            TextField(
              key: const ValueKey('repeat-password'),
              controller: _repeat,
              enabled: !_working,
              obscureText: _hidden,
              autocorrect: false,
              enableSuggestions: false,
              textDirection: TextDirection.ltr,
              style: type.body(),
              decoration: decoration(s.repeatPassword),
              onSubmitted: (_) => _savePassword(),
            ),
          ],
        ),
      ),
      const SizedBox(height: 16),
      FilledButton(
        onPressed: _working ? null : _savePassword,
        child: _working ? const _Spinner() : Text(s.savePassword),
      ),
    ];
  }

  List<Widget> _doneStep(AppState app) {
    final s = app.s;
    final type = app.type;
    return [
      const Icon(Icons.check_circle_outline, color: Palette.brand, size: 40),
      const SizedBox(height: 12),
      Text(s.passwordChanged, style: type.body(), textAlign: TextAlign.center),
      const SizedBox(height: 16),
      FilledButton(onPressed: () => Navigator.of(context).pop(), child: Text(s.backToSignIn)),
    ];
  }
}

class _Spinner extends StatelessWidget {
  const _Spinner();

  @override
  Widget build(BuildContext context) => const SizedBox(
    width: 18,
    height: 18,
    child: CircularProgressIndicator(strokeWidth: 2.4, color: Palette.onBand),
  );
}
