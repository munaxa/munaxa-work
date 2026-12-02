import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../app/app_state.dart';
import '../../auth/identity_client.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';

enum _Stage { code, password, done }

/// "First time, or forgot your password?" for staff with no work email (Work ADR-0083, Identity
/// ADR-0015): the organisation, the employee number and the 8-digit setup code the administrator
/// gave them in Munaxa Work, then the person's own new password. The administrator never sets or
/// sees it.
///
/// The reset token Identity gives for a right code lives only in this screen's memory, and the new
/// password is sent once and never kept.
class SetupCodeScreen extends StatefulWidget {
  const SetupCodeScreen({super.key, this.organization = '', this.employeeNumber = ''});

  final String organization;
  final String employeeNumber;

  @override
  State<SetupCodeScreen> createState() => _SetupCodeScreenState();
}

class _SetupCodeScreenState extends State<SetupCodeScreen> {
  late final _organization = TextEditingController(text: widget.organization);
  late final _number = TextEditingController(text: widget.employeeNumber);
  final _code = TextEditingController();
  final _password = TextEditingController();
  final _repeat = TextEditingController();
  _Stage _stage = _Stage.code;
  bool _working = false;
  bool _hidden = true;
  String? _error;
  String? _resetToken;
  String? _resetOrganization;

  @override
  void dispose() {
    _organization.dispose();
    _number.dispose();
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
  ).s.setupError(answer.error ?? 'failed', retryAfterSeconds: answer.retryAfterSeconds);

  Future<void> _checkCode() async {
    final s = AppScope.of(context).s;
    final organization = _organization.text.trim();
    final number = _number.text.trim();
    final code = _code.text.replaceAll(RegExp(r'\s'), '');
    if (organization.isEmpty || number.isEmpty || code.length != 8) {
      setState(() => _error = s.fillSetup);
      return;
    }
    await _run((identity) async {
      final answer = await identity.redeemSetupCode(
        organization: organization,
        employeeNumber: number,
        code: code,
      );
      if (!mounted) return;
      final token = answer.text('reset_token');
      final named = answer.text('organization');
      _code.clear();
      if (answer.ok && token != null && named != null) {
        _resetToken = token;
        _resetOrganization = named;
        setState(() => _stage = _Stage.password);
      } else {
        HapticFeedback.heavyImpact();
        setState(() => _error = _message(answer));
      }
    });
  }

  Future<void> _savePassword() async {
    final app = AppScope.of(context);
    final password = _password.text;
    if (password.isEmpty) return;
    if (password != _repeat.text) {
      setState(() => _error = app.s.passwordsDiffer);
      return;
    }
    final token = _resetToken;
    final organization = _resetOrganization;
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
        // The next sign-in on this phone is by number, at this organisation.
        await app.rememberSignIn(byNumber: true, organization: _organization.text.trim());
        if (!mounted) return;
        setState(() => _stage = _Stage.done);
        return;
      }
      if (answer.error == 'expired') {
        // The token is spent or ended: the administrator gives a new code.
        _resetToken = null;
        _password.clear();
        _repeat.clear();
        _stage = _Stage.code;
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
            Text(s.setupTitle, style: type.title(color: Palette.onBand)),
            const SizedBox(height: 20),
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(color: Palette.card, borderRadius: BorderRadius.circular(24)),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  ...switch (_stage) {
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

  List<Widget> _codeStep(AppState app) {
    final s = app.s;
    final type = app.type;
    return [
      Text(s.setupBody, style: type.body(color: Palette.muted)),
      const SizedBox(height: 16),
      TextField(
        key: const ValueKey('setup-organization'),
        controller: _organization,
        enabled: !_working,
        keyboardType: TextInputType.url,
        autocorrect: false,
        enableSuggestions: false,
        textDirection: TextDirection.ltr,
        style: type.body(),
        decoration: InputDecoration(
          labelText: s.organization,
          prefixIcon: const Icon(Icons.apartment_outlined),
        ),
      ),
      const SizedBox(height: 12),
      TextField(
        key: const ValueKey('setup-number'),
        controller: _number,
        enabled: !_working,
        keyboardType: TextInputType.visiblePassword,
        autocorrect: false,
        enableSuggestions: false,
        textDirection: TextDirection.ltr,
        inputFormatters: [LengthLimitingTextInputFormatter(64)],
        style: type.body(),
        decoration: InputDecoration(
          labelText: s.employeeNumber,
          prefixIcon: const Icon(Icons.badge_outlined),
        ),
      ),
      const SizedBox(height: 12),
      TextField(
        key: const ValueKey('setup-code'),
        controller: _code,
        enabled: !_working,
        textAlign: TextAlign.center,
        textDirection: TextDirection.ltr,
        keyboardType: TextInputType.number,
        autofillHints: const [AutofillHints.oneTimeCode],
        inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(8)],
        style: type.figure(size: 24).copyWith(letterSpacing: 6),
        decoration: InputDecoration(
          labelText: s.setupCode,
          floatingLabelAlignment: FloatingLabelAlignment.center,
        ),
        onSubmitted: (_) => _checkCode(),
      ),
      const SizedBox(height: 16),
      FilledButton(
        onPressed: _working ? null : _checkCode,
        child: _working ? const _Spinner() : Text(s.verify),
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
              key: const ValueKey('setup-new-password'),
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
              key: const ValueKey('setup-repeat-password'),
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
      Text(s.passwordSet, style: type.body(), textAlign: TextAlign.center),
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
