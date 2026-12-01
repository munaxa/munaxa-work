import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../app/app_state.dart';
import '../../auth/session.dart';
import '../../theme/theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';

/// The first screen: the Munaxa Work logo on the deep band, and the sign-in form on a white card.
///
/// The address and password are typed here and sent once to Munaxa Identity (its ADR-0012), then
/// the two-step code on the same card. Microsoft or Google sign-in, and setting two-step up, open
/// in the browser, because those pages must be shown as they are.
class SignInScreen extends StatelessWidget {
  const SignInScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;
    final step = app.session.step;
    return Scaffold(
      backgroundColor: Palette.band,
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
          children: [
            Align(
              alignment: AlignmentDirectional.centerEnd,
              child: TextButton(
                onPressed: () => app.setLanguage(app.language == 'ar' ? 'en' : 'ar'),
                style: TextButton.styleFrom(foregroundColor: Palette.onBand),
                // The other language's name in its own font.
                child: Text(
                  s.otherLanguage,
                  style: AppType(app.language == 'ar' ? 'en' : 'ar').strong(color: Palette.onBand),
                ),
              ),
            ),
            const SizedBox(height: 12),
            const MunaxaWorkLogo(height: 44),
            const SizedBox(height: 20),
            Text(s.signInTagline, style: type.title(color: Palette.onBand)),
            const SizedBox(height: 6),
            Text(s.signInBody, style: type.body(color: Palette.onBandMuted)),
            const SizedBox(height: 24),
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(color: Palette.card, borderRadius: BorderRadius.circular(24)),
              child: AnimatedSize(
                duration: const Duration(milliseconds: 200),
                alignment: Alignment.topCenter,
                child: switch (step) {
                  null => const _PasswordForm(),
                  SignInStep(isTwoStep: true) => const _TwoStepForm(),
                  _ => const _OrganizationChoice(),
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Address and password, or Microsoft or Google in the browser.
class _PasswordForm extends StatefulWidget {
  const _PasswordForm();

  @override
  State<_PasswordForm> createState() => _PasswordFormState();
}

class _PasswordFormState extends State<_PasswordForm> {
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _passwordFocus = FocusNode();
  bool _hidden = true;
  String? _local;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    _passwordFocus.dispose();
    super.dispose();
  }

  Future<void> _submit(AppState app) async {
    final email = _email.text.trim();
    final password = _password.text;
    if (email.isEmpty || password.isEmpty) {
      setState(() => _local = app.s.fillBoth);
      return;
    }
    setState(() => _local = null);
    FocusScope.of(context).unfocus();
    await app.session.signInWithPassword(email, password);
    if (!mounted) return;
    final session = app.session;
    if (session.phase == SessionPhase.signedIn) {
      TextInput.finishAutofillContext();
    } else if (session.lastError != null) {
      // A refused password is cleared, so it is not left on the screen; the address stays.
      _password.clear();
      HapticFeedback.heavyImpact();
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;
    final session = app.session;
    final working = session.working;
    final browser = session.phase == SessionPhase.signingIn;
    final error = session.lastError;
    return AutofillGroup(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(header: true, child: Text(s.signInTitle, style: type.heading())),
          const SizedBox(height: 16),
          TextField(
            controller: _email,
            enabled: !working && !browser,
            keyboardType: TextInputType.emailAddress,
            textInputAction: TextInputAction.next,
            autocorrect: false,
            enableSuggestions: false,
            textDirection: TextDirection.ltr,
            autofillHints: const [AutofillHints.email, AutofillHints.username],
            style: type.body(),
            decoration: InputDecoration(labelText: s.email, prefixIcon: const Icon(Icons.mail_outline)),
            onSubmitted: (_) => _passwordFocus.requestFocus(),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _password,
            focusNode: _passwordFocus,
            enabled: !working && !browser,
            obscureText: _hidden,
            keyboardType: TextInputType.visiblePassword,
            textInputAction: TextInputAction.done,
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
            onSubmitted: (_) => _submit(app),
          ),
          if (_local != null || error != null) ...[
            const SizedBox(height: 12),
            _ErrorBox(_local ?? s.signInError(error!, retryAfterSeconds: session.retryAfterSeconds)),
          ],
          if (error != null && s.needsBrowser(error)) ...[
            const SizedBox(height: 12),
            OutlinedButton(
              onPressed: browser ? null : () => session.signIn(),
              child: Text(s.continueInBrowser),
            ),
          ],
          const SizedBox(height: 16),
          FilledButton(
            onPressed: working || browser ? null : () => _submit(app),
            style: _busyStyle,
            child: working ? _Busy(label: s.signingIn) : Text(s.signInButton),
          ),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(
              onPressed: () =>
                  launchUrl(app.config.forgotPasswordUri(app.language), mode: LaunchMode.externalApplication),
              style: TextButton.styleFrom(foregroundColor: Palette.brand),
              child: Text(s.forgotPassword),
            ),
          ),
          const SizedBox(height: 4),
          Row(
            children: [
              const Expanded(child: Divider(color: Palette.border)),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 12),
                child: Text(s.orDivider, style: type.small()),
              ),
              const Expanded(child: Divider(color: Palette.border)),
            ],
          ),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: working || browser ? null : () => session.signIn(),
            icon: const Icon(Icons.open_in_new, size: 18),
            label: Text(browser ? s.waitingForBrowser : s.signInWithCompany),
          ),
        ],
      ),
    );
  }
}

/// The two-step code from the authenticator app, or a recovery code.
class _TwoStepForm extends StatefulWidget {
  const _TwoStepForm();

  @override
  State<_TwoStepForm> createState() => _TwoStepFormState();
}

class _TwoStepFormState extends State<_TwoStepForm> {
  final _code = TextEditingController();
  bool _recovery = false;

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  Future<void> _submit(AppState app) async {
    final value = _code.text.trim();
    if (value.isEmpty) return;
    if (_recovery) {
      await app.session.submitTwoStep(recoveryCode: value);
    } else {
      if (value.length != 6) return;
      await app.session.submitTwoStep(code: value);
    }
    if (!mounted) return;
    if (app.session.lastError != null) {
      _code.clear();
      HapticFeedback.heavyImpact();
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;
    final session = app.session;
    final working = session.working;
    final error = session.lastError;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            IconButton(
              tooltip: s.back,
              onPressed: working ? null : session.cancelStep,
              icon: const BackButtonIcon(),
            ),
            const SizedBox(width: 4),
            Expanded(
              child: Semantics(header: true, child: Text(s.twoStepTitle, style: type.heading())),
            ),
          ],
        ),
        const SizedBox(height: 8),
        Text(_recovery ? s.recoveryBody : s.twoStepBody, style: type.body(color: Palette.muted)),
        const SizedBox(height: 16),
        TextField(
          key: ValueKey(_recovery),
          controller: _code,
          autofocus: true,
          enabled: !working,
          textAlign: TextAlign.center,
          textDirection: TextDirection.ltr,
          keyboardType: _recovery ? TextInputType.visiblePassword : TextInputType.number,
          autofillHints: _recovery ? null : const [AutofillHints.oneTimeCode],
          inputFormatters: _recovery
              ? [LengthLimitingTextInputFormatter(40)]
              : [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
          autocorrect: false,
          enableSuggestions: false,
          style: _recovery ? type.body() : type.figure(size: 26).copyWith(letterSpacing: 8),
          decoration: InputDecoration(
            labelText: _recovery ? s.recoveryCode : s.twoStepCode,
            floatingLabelAlignment: FloatingLabelAlignment.center,
          ),
          onChanged: (value) {
            // Six digits are the whole code: no need to reach for the button.
            if (!_recovery && value.length == 6) _submit(app);
          },
          onSubmitted: (_) => _submit(app),
        ),
        if (error != null) ...[
          const SizedBox(height: 12),
          _ErrorBox(s.signInError(error, retryAfterSeconds: session.retryAfterSeconds)),
        ],
        const SizedBox(height: 16),
        FilledButton(
          onPressed: working ? null : () => _submit(app),
          style: _busyStyle,
          child: working ? _Busy(label: s.signingIn) : Text(s.verify),
        ),
        const SizedBox(height: 4),
        TextButton(
          onPressed: working
              ? null
              : () => setState(() {
                  _recovery = !_recovery;
                  _code.clear();
                }),
          style: TextButton.styleFrom(foregroundColor: Palette.brand),
          child: Text(_recovery ? s.useAuthenticator : s.useRecoveryCode),
        ),
      ],
    );
  }
}

/// The person's own organisations, after their password was proven.
class _OrganizationChoice extends StatelessWidget {
  const _OrganizationChoice();

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;
    final session = app.session;
    final options = session.step?.organizations ?? const [];
    final error = session.lastError;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            IconButton(
              tooltip: s.back,
              onPressed: session.working ? null : session.cancelStep,
              icon: const BackButtonIcon(),
            ),
            const SizedBox(width: 4),
            Expanded(
              child: Semantics(header: true, child: Text(s.chooseCompanyTitle, style: type.heading())),
            ),
          ],
        ),
        const SizedBox(height: 8),
        Text(s.chooseCompanyBody, style: type.body(color: Palette.muted)),
        if (error != null) ...[const SizedBox(height: 12), _ErrorBox(s.signInError(error))],
        const SizedBox(height: 12),
        for (final option in options)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: OutlinedButton(
              onPressed: session.working ? null : () => session.pickOrganization(option.key),
              style: OutlinedButton.styleFrom(alignment: AlignmentDirectional.centerStart),
              child: Row(
                children: [
                  Initials(option.name, size: 32),
                  const SizedBox(width: 12),
                  Expanded(child: Text(option.name, style: type.strong())),
                  const Icon(Icons.chevron_right, color: Palette.muted),
                ],
              ),
            ),
          ),
      ],
    );
  }
}

class _ErrorBox extends StatelessWidget {
  const _ErrorBox(this.text);

  final String text;

  @override
  Widget build(BuildContext context) {
    final type = AppScope.of(context).type;
    return Semantics(
      liveRegion: true,
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: const Color(0xFFFCEDED), borderRadius: BorderRadius.circular(12)),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Icon(Icons.error_outline, size: 18, color: Palette.danger),
            const SizedBox(width: 8),
            Expanded(
              child: Text(text, style: type.small(color: Palette.danger)),
            ),
          ],
        ),
      ),
    );
  }
}

class _Busy extends StatelessWidget {
  const _Busy({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      const SizedBox(
        width: 18,
        height: 18,
        child: CircularProgressIndicator(strokeWidth: 2.4, color: Palette.onBand),
      ),
      const SizedBox(width: 12),
      Flexible(child: Text(label, overflow: TextOverflow.ellipsis)),
    ],
  );
}

/// While a step is with Identity the button keeps its colour, so the spinner on it stays visible.
final _busyStyle = FilledButton.styleFrom(
  disabledBackgroundColor: Palette.brand.withValues(alpha: 0.85),
  disabledForegroundColor: Palette.onBand,
);
