import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../app/app_state.dart';
import '../../auth/session.dart';
import '../../theme/theme.dart';
import '../widgets/brand.dart';
import '../widgets/code_boxes.dart';
import '../widgets/common.dart';
import 'forgot_password_screen.dart';
import 'setup_code_screen.dart';

/// Whether "Sign in with Microsoft or Google" is offered. On iPhone the browser can only hand the
/// sign-in back to the app through a Universal Link, which needs the Associated Domains entitlement
/// and an apple-app-site-association file carrying the Apple Team ID (ADR-0099). Until a build sets
/// MUNAXA_IOS_COMPANY_SIGN_IN=true with those in place, the iPhone app does not show a button that
/// would leave the person in Safari (App Store guideline 2.1, ADR-0101). Android is unchanged.
bool companySignInOffered() =>
    defaultTargetPlatform != TargetPlatform.iOS || const bool.fromEnvironment('MUNAXA_IOS_COMPANY_SIGN_IN');

/// Whether "Sign in with a passkey" is offered (Identity ADR-0018). Android asks the phone itself.
/// An iPhone can only sign in with a passkey on the Munaxa page in the browser, and that page can
/// only hand the sign-in back to the app through the same Universal Link as Microsoft or Google
/// sign-in, so the iPhone shows it only where [companySignInOffered] does.
bool passkeySignInOffered(AppState app) =>
    app.session.passkeys.inApp || (defaultTargetPlatform == TargetPlatform.iOS && companySignInOffered());

/// The first screen: a light header with the Munaxa Work logo and a faint Munaxa mark, and the
/// sign-in form on white below it (Daylight split, owner, 14 Dec 2026).
///
/// The address and password are typed here and sent once to Munaxa Identity (its ADR-0012), then
/// the two-step code on the same card. For Microsoft or Google sign-in the address is typed here
/// too, and the browser opens straight at the company's page for the password only (Identity
/// ADR-0014). A forgotten password is reset on the app's own screens.
///
/// Staff with no work email sign in with their organisation, their employee number and their
/// password instead (Work ADR-0083, Identity ADR-0015), and set that password with a one-time
/// setup code from their administrator. The phone remembers which way, and the organisation.
class SignInScreen extends StatelessWidget {
  const SignInScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;
    final step = app.session.step;
    return Scaffold(
      backgroundColor: Palette.card,
      body: ListView(
        padding: EdgeInsets.zero,
        children: [
          // The light header (Daylight split, owner, 14 Dec 2026): a pale wash of the Work colour,
          // the logo, a welcome and one line about the app, and the large faint Munaxa mark on the
          // right in both languages.
          Container(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [Palette.brandTint, Palette.card],
              ),
            ),
            child: Stack(
              clipBehavior: Clip.hardEdge,
              children: [
                const Positioned(right: -56, top: 36, child: MunaxaWatermark(height: 190)),
                SafeArea(
                  bottom: false,
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(24, 4, 24, 24),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Align(
                          alignment: AlignmentDirectional.centerEnd,
                          child: TextButton(
                            onPressed: () => app.setLanguage(app.language == 'ar' ? 'en' : 'ar'),
                            style: TextButton.styleFrom(foregroundColor: Palette.muted),
                            // The other language's name in its own font.
                            child: Text(
                              s.otherLanguage,
                              style: AppType(app.language == 'ar' ? 'en' : 'ar').strong(color: Palette.muted),
                            ),
                          ),
                        ),
                        const SizedBox(height: 8),
                        const MunaxaWorkLogo(height: 40, onLight: true),
                        const SizedBox(height: 24),
                        Semantics(
                          header: true,
                          child: Text(s.signInWelcome, style: type.title(color: Palette.brandText)),
                        ),
                        const SizedBox(height: 6),
                        Text(s.signInTagline, style: type.body(color: Palette.muted)),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
          SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(24, 8, 24, 24),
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
          ),
        ],
      ),
    );
  }
}

/// Address and password, or Microsoft or Google in the browser; or organisation, employee number
/// and password.
class _PasswordForm extends StatefulWidget {
  const _PasswordForm();

  @override
  State<_PasswordForm> createState() => _PasswordFormState();
}

class _PasswordFormState extends State<_PasswordForm> {
  final _email = TextEditingController();
  final _organization = TextEditingController();
  final _number = TextEditingController();
  final _password = TextEditingController();
  final _numberFocus = FocusNode();
  final _passwordFocus = FocusNode();
  bool _hidden = true;
  bool? _byNumber;
  String? _local;

  /// Whether the organisation is typed here. Once this phone has signed in with one, it is kept and
  /// shown as a line with "Change", like a connection setting: the person types only their number
  /// and password (owner request, 2 Dec 2026).
  bool _editOrganization = true;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_byNumber == null) {
      final app = AppScope.of(context);
      _byNumber = app.signInByNumber;
      _organization.text = app.signInOrganization;
      _editOrganization = app.signInOrganization.isEmpty;
    }
  }

  @override
  void dispose() {
    _email.dispose();
    _organization.dispose();
    _number.dispose();
    _numberFocus.dispose();
    _password.dispose();
    _passwordFocus.dispose();
    super.dispose();
  }

  Future<void> _submit(AppState app) async {
    final byNumber = _byNumber ?? false;
    final organization = _organization.text.trim();
    final identifier = byNumber ? _number.text.trim() : _email.text.trim();
    final password = _password.text;
    if (identifier.isEmpty || password.isEmpty || (byNumber && organization.isEmpty)) {
      setState(() => _local = byNumber ? app.s.fillNumber : app.s.fillBoth);
      return;
    }
    setState(() => _local = null);
    FocusScope.of(context).unfocus();
    await app.session.signInWithPassword(identifier, password, organization: byNumber ? organization : null);
    if (!mounted) return;
    final session = app.session;
    if (session.phase == SessionPhase.signedIn || session.step != null) {
      // The password was right: remember how this phone signs in, and the organisation.
      await app.rememberSignIn(byNumber: byNumber, organization: byNumber ? organization : null);
      if (byNumber && mounted) setState(() => _editOrganization = false);
    }
    if (session.phase == SessionPhase.signedIn) {
      TextInput.finishAutofillContext();
    } else if (session.lastError != null) {
      // A refused password is cleared, so it is not left on the screen; the address stays.
      _password.clear();
      HapticFeedback.heavyImpact();
    }
  }

  /// Microsoft or Google: the work email from this screen goes with it, so the browser opens at
  /// the company's own page and only the password is typed there.
  Future<void> _company(AppState app) async {
    final email = _email.text.trim();
    if (email.isEmpty || !email.contains('@')) {
      setState(() => _local = app.s.emailFirst);
      return;
    }
    setState(() => _local = null);
    FocusScope.of(context).unfocus();
    _password.clear();
    await app.session.signIn(email: email, language: app.language);
  }

  /// Android: the phone's own passkey sheet. iPhone (once Universal Links are in place): the Munaxa
  /// page in the browser, which offers the passkey there.
  Future<void> _passkey(AppState app) async {
    setState(() => _local = null);
    FocusScope.of(context).unfocus();
    _password.clear();
    if (app.session.passkeys.inApp) {
      await app.session.signInWithPasskey();
    } else {
      await app.session.signIn(language: app.language);
    }
  }

  void _switch() => setState(() {
    _byNumber = !(_byNumber ?? false);
    _local = null;
    _password.clear();
  });

  String _errorText(AppState app, String error) => (_byNumber ?? false) && error == 'invalid_credentials'
      ? app.s.numberNotMatching
      : app.s.signInError(error, retryAfterSeconds: app.session.retryAfterSeconds);

  Widget _organizationField(AppState app, {required bool enabled}) {
    final s = app.s;
    final type = app.type;
    return TextField(
      key: const ValueKey('sign-in-organization'),
      controller: _organization,
      enabled: enabled,
      keyboardType: TextInputType.url,
      textInputAction: TextInputAction.next,
      autocorrect: false,
      enableSuggestions: false,
      textDirection: TextDirection.ltr,
      style: type.body(),
      decoration: InputDecoration(
        labelText: s.organization,
        helperText: s.organizationHint,
        prefixIcon: const Icon(Icons.apartment_outlined),
      ),
      onSubmitted: (_) => _numberFocus.requestFocus(),
    );
  }

  List<Widget> _numberFields(AppState app, {required bool enabled}) {
    final s = app.s;
    final type = app.type;
    return [
      if (_editOrganization || _organization.text.trim().isEmpty)
        _organizationField(app, enabled: enabled)
      else
        _KeptOrganization(
          label: s.organization,
          name: _organization.text.trim(),
          change: s.changeOrganization,
          onChange: enabled ? () => setState(() => _editOrganization = true) : null,
        ),
      const SizedBox(height: 12),
      TextField(
        key: const ValueKey('sign-in-number'),
        controller: _number,
        focusNode: _numberFocus,
        enabled: enabled,
        keyboardType: TextInputType.visiblePassword,
        textInputAction: TextInputAction.next,
        autocorrect: false,
        enableSuggestions: false,
        textDirection: TextDirection.ltr,
        autofillHints: const [AutofillHints.username],
        inputFormatters: [LengthLimitingTextInputFormatter(64)],
        style: type.body(),
        decoration: InputDecoration(labelText: s.employeeNumber, prefixIcon: const Icon(Icons.badge_outlined)),
        onSubmitted: (_) => _passwordFocus.requestFocus(),
      ),
    ];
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
    final byNumber = _byNumber ?? false;
    return AutofillGroup(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (byNumber)
            ..._numberFields(app, enabled: !working && !browser)
          else
            TextField(
              key: const ValueKey('sign-in-email'),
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
            ErrorNote(_local ?? _errorText(app, error!)),
          ],
          if (error != null && s.needsBrowser(error)) ...[
            const SizedBox(height: 12),
            OutlinedButton(onPressed: browser ? null : () => session.signIn(), child: Text(s.continueInBrowser)),
          ],
          const SizedBox(height: 16),
          FilledButton(
            onPressed: working || browser ? null : () => _submit(app),
            style: _busyStyle,
            child: working ? _Busy(label: s.signingIn) : Text(s.signInButton),
          ),
          if (passkeySignInOffered(app)) ...[
            const SizedBox(height: 8),
            OutlinedButton.icon(
              key: const ValueKey('sign-in-passkey'),
              onPressed: working || browser ? null : () => _passkey(app),
              icon: const Icon(Icons.fingerprint, size: 20),
              label: Text(s.signInWithPasskey),
            ),
          ],
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(
              onPressed: working || browser
                  ? null
                  : () => Navigator.of(context).push(
                      MaterialPageRoute<void>(
                        builder: (_) => byNumber
                            ? SetupCodeScreen(
                                organization: _organization.text.trim(),
                                employeeNumber: _number.text.trim(),
                              )
                            : ForgotPasswordScreen(email: _email.text.trim()),
                      ),
                    ),
              style: TextButton.styleFrom(foregroundColor: Palette.brandText),
              child: Text(byNumber ? s.haveSetupCode : s.forgotPassword),
            ),
          ),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(
              key: const ValueKey('sign-in-switch'),
              onPressed: working || browser ? null : _switch,
              style: TextButton.styleFrom(foregroundColor: Palette.brandText),
              child: Text(byNumber ? s.withEmail : s.withEmployeeNumber),
            ),
          ),
          if (!byNumber && companySignInOffered()) ...[
            const SizedBox(height: 4),
            Row(
              children: [
                Expanded(child: Divider(color: Palette.border)),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  child: Text(s.orDivider, style: type.small()),
                ),
                Expanded(child: Divider(color: Palette.border)),
              ],
            ),
            const SizedBox(height: 12),
            OutlinedButton.icon(
              onPressed: working || browser ? null : () => _company(app),
              icon: const Icon(Icons.open_in_new, size: 18),
              label: Text(browser ? s.waitingForBrowser : s.signInWithCompany),
            ),
          ],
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
            IconButton(tooltip: s.back, onPressed: working ? null : session.cancelStep, icon: const BackButtonIcon()),
            const SizedBox(width: 4),
            Expanded(
              child: Semantics(header: true, child: Text(s.twoStepTitle, style: type.heading())),
            ),
          ],
        ),
        const SizedBox(height: 8),
        Text(_recovery ? s.recoveryBody : s.twoStepBody, style: type.body(color: Palette.muted)),
        const SizedBox(height: 16),
        if (_recovery)
          TextField(
            key: const ValueKey(true),
            controller: _code,
            autofocus: true,
            enabled: !working,
            textAlign: TextAlign.center,
            textDirection: TextDirection.ltr,
            keyboardType: TextInputType.visiblePassword,
            inputFormatters: [LengthLimitingTextInputFormatter(40)],
            autocorrect: false,
            enableSuggestions: false,
            style: type.body(),
            decoration: InputDecoration(
              labelText: s.recoveryCode,
              floatingLabelAlignment: FloatingLabelAlignment.center,
            ),
            onSubmitted: (_) => _submit(app),
          )
        else ...[
          // Six rounded gray boxes, a dash in the middle, no coloured ring (owner, 16 Dec 2026).
          ExcludeSemantics(
            child: Text(
              s.twoStepCode,
              style: type.small(color: Palette.ink, weight: FontWeight.w500),
            ),
          ),
          const SizedBox(height: 8),
          CodeBoxes(
            key: const ValueKey(false),
            controller: _code,
            label: s.twoStepCode,
            enabled: !working,
            // Six digits are the whole code: no need to reach for the button.
            onChanged: (value) {
              if (value.length == 6) _submit(app);
            },
            onSubmitted: (_) => _submit(app),
          ),
        ],
        if (error != null) ...[
          const SizedBox(height: 12),
          ErrorNote(s.signInError(error, retryAfterSeconds: session.retryAfterSeconds)),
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
          style: TextButton.styleFrom(foregroundColor: Palette.brandText),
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
        if (error != null) ...[const SizedBox(height: 12), ErrorNote(s.signInError(error))],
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
                  Icon(Icons.chevron_right, color: Palette.muted),
                ],
              ),
            ),
          ),
      ],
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
      SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2.4, color: Palette.onBand)),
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

/// The organisation this phone signs in to, kept from the last sign-in, with a way to change it.
class _KeptOrganization extends StatelessWidget {
  const _KeptOrganization({required this.label, required this.name, required this.change, this.onChange});

  final String label;
  final String name;
  final String change;
  final VoidCallback? onChange;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final type = app.type;
    return Row(
      key: const ValueKey('sign-in-organization-kept'),
      children: [
        const Icon(Icons.apartment_outlined),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(label, style: type.small()),
              Text(name, style: type.body(), textDirection: TextDirection.ltr),
            ],
          ),
        ),
        TextButton(onPressed: onChange, child: Text(change)),
      ],
    );
  }
}
