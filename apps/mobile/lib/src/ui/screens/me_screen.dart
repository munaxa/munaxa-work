import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../theme/theme.dart';
import '../widgets/common.dart';
import 'change_password_screen.dart';
import 'devices_screen.dart';
import 'my_letters_screen.dart';
import 'my_profile_screen.dart';
import 'passkeys_screen.dart';
import 'two_step_screen.dart';

const appVersion = String.fromEnvironment('MUNAXA_APP_VERSION', defaultValue: '1.0.0');

/// How to ask for the account to be deleted (Google Play account deletion rule). The employer owns
/// the account, so the app only opens this page; the Arabic reader lands on its Arabic section.
Uri deleteAccountPage(String language) =>
    Uri.parse('https://www.munaxa.com/delete-account${language == 'ar' ? '#arabic' : ''}');

/// What the app collects and why (Google Play User Data policy, App Store guideline 5.1.1(i)): the
/// same address the store listings name, the Arabic reader landing on its Arabic section.
Uri privacyPolicyPage(String language) =>
    Uri.parse('https://www.munaxa.com/privacy/work-app${language == 'ar' ? '#arabic' : ''}');

/// Who I am here, and this phone's settings.
class MeScreen extends StatelessWidget {
  const MeScreen({super.key, this.panel = false});

  /// Opened from my picture at the top right (owner, 16 Dec 2026: no Me tab): a title with Done.
  final bool panel;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;
    final me = app.me;
    final name =
        app.profile?.displayName.inLanguage(app.language) ?? me?.employment?.name.inLanguage(app.language) ?? '';
    final company = app.profile?.organizationName.inLanguage(app.language);
    final manager = me?.manager?.name.inLanguage(app.language);
    final number = me?.employment?.number;
    final children = <Widget>[
        CardBox(
          child: Row(
            children: [
              OwnAvatar(name, size: 56),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(name, style: type.heading()),
                    if (company != null) Text(company, style: type.small()),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        CardBox(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
          child: Column(
            children: [
              if (manager != null) _Fact(label: s.manager, value: manager),
              if (number != null) _Fact(label: s.employeeNumber, value: number),
              if (company != null) _Fact(label: s.company, value: company),
            ],
          ),
        ),
        if (app.canSeeOwnProfile || app.canAskForLetters) ...[
          SectionTitle(s.myDetails),
          CardBox(
            padding: const EdgeInsets.symmetric(vertical: 4),
            child: Column(
              children: _between([
                if (app.canSeeOwnProfile)
                  _Link(
                    icon: Icons.badge_outlined,
                    title: s.myProfile,
                    detail: s.myProfileHint,
                    open: (_) => const MyProfileScreen(),
                  ),
                if (app.canAskForLetters)
                  _Link(
                    icon: Icons.description_outlined,
                    title: s.myLetters,
                    detail: s.myLettersHint,
                    open: (_) => const MyLettersScreen(),
                  ),
              ]),
            ),
          ),
        ],
        SectionTitle(s.security),
        CardBox(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: Column(
            children: _between([
              _Link(icon: Icons.password_outlined, title: s.changePassword, open: (_) => const ChangePasswordScreen()),
              _Link(icon: Icons.key_outlined, title: s.twoStepSettings, open: (_) => const TwoStepScreen()),
              _Link(
                icon: Icons.devices_outlined,
                title: s.devices,
                detail: s.devicesHint,
                open: (_) => const DevicesScreen(),
              ),
              if (app.session.passkeys.inApp)
                _Link(icon: Icons.fingerprint, title: s.passkeys, open: (_) => const PasskeysScreen())
              else
                _Link(
                  icon: Icons.fingerprint,
                  title: s.passkeys,
                  detail: s.passkeysOnTheWeb,
                  external: true,
                  onTap: () => openPasskeysPage(context, app),
                ),
              _Link(
                icon: Icons.person_remove_outlined,
                title: s.deleteAccount,
                detail: s.deleteAccountHint,
                external: true,
                onTap: () async {
                  final opened = await launchUrl(deleteAccountPage(app.language), mode: LaunchMode.externalApplication);
                  if (!opened && context.mounted) showToast(context, s.deleteAccountUnavailable);
                },
              ),
              _Link(
                icon: Icons.privacy_tip_outlined,
                title: s.privacyPolicy,
                detail: s.privacyPolicyHint,
                external: true,
                onTap: () async {
                  final opened = await launchUrl(privacyPolicyPage(app.language), mode: LaunchMode.externalApplication);
                  if (!opened && context.mounted) showToast(context, s.privacyPolicyUnavailable);
                },
              ),
            ]),
          ),
        ),
        SectionTitle(s.settings),
        CardBox(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                child: SideBySide(
                  gap: 12,
                  main: Text(s.languageLabel, style: type.body()),
                  trailing: _LanguageChoice(app.language, onChanged: app.setLanguage),
                ),
              ),
              Divider(height: 1, color: Palette.hairline),
              // Light, dark, or as the phone is set (owner, 8 Dec 2026).
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(s.appearance, style: type.body()),
                    const SizedBox(height: 8),
                    _AppearanceChoice(app.appearance, onChanged: app.setAppearance),
                  ],
                ),
              ),
              Divider(height: 1, color: Palette.hairline),
              SwitchListTile(
                secondary: Icon(Icons.fingerprint, color: Palette.brand),
                title: Text(s.appLock, style: type.body()),
                subtitle: Text(s.appLockHelp, style: type.small()),
                value: app.lockEnabled,
                activeThumbColor: Palette.brand,
                onChanged: (on) async {
                  final ok = await app.setLock(on);
                  if (!context.mounted || !on) return;
                  showToast(context, ok ? s.appLockOn : s.appLockUnavailable);
                },
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        OutlinedButton.icon(
          onPressed: app.signOut,
          icon: Icon(Icons.logout, color: Palette.danger),
          style: OutlinedButton.styleFrom(foregroundColor: Palette.danger),
          label: Text(s.signOut),
        ),
        const SizedBox(height: 16),
        Center(
          child: Text(
            s.version(appVersion, app.config.environmentLabel),
            style: type.tiny(),
            textDirection: TextDirection.ltr,
          ),
        ),
    ];
    if (!panel) return PlainPage(title: s.tabYou, onRefresh: app.loadProfile, children: children);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 8, 4),
          child: Row(
            children: [
              Expanded(
                child: Semantics(header: true, child: Text(s.tabMe, style: type.title())),
              ),
              TextButton(
                key: const Key('me-done'),
                onPressed: () => Navigator.of(context).pop(),
                child: Text(s.done, style: type.strong(color: Palette.brandText)),
              ),
            ],
          ),
        ),
        Expanded(
          child: RefreshIndicator(
            color: Palette.brand,
            onRefresh: app.loadProfile,
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: EdgeInsets.fromLTRB(16, 8, 16, MediaQuery.paddingOf(context).bottom + 24),
              children: children,
            ),
          ),
        ),
      ],
    );
  }
}

List<Widget> _between(List<Widget> rows) => [
  for (final (i, row) in rows.indexed) ...[if (i > 0) Divider(height: 1, color: Palette.hairline), row],
];

/// A row that opens another screen, or with [onTap] does something else, such as opening a web page
/// ([external] shows the open-in-browser mark instead of the chevron).
class _Link extends StatelessWidget {
  const _Link({required this.icon, required this.title, this.open, this.onTap, this.detail, this.external = false})
    : assert(open != null || onTap != null);

  final IconData icon;
  final String title;
  final String? detail;
  final WidgetBuilder? open;
  final VoidCallback? onTap;
  final bool external;

  @override
  Widget build(BuildContext context) {
    final type = AppScope.of(context).type;
    return ListTile(
      leading: Icon(icon, color: Palette.brand),
      title: Text(title, style: type.body()),
      subtitle: detail == null ? null : Text(detail!, style: type.small()),
      trailing: Icon(external ? Icons.open_in_new : Icons.chevron_right, color: Palette.muted),
      onTap: onTap ?? () => Navigator.of(context).push(MaterialPageRoute<void>(builder: open!)),
    );
  }
}

class _Fact extends StatelessWidget {
  const _Fact({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final type = AppScope.of(context).type;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 10),
      child: largeText(context)
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(label, style: type.small()),
                Text(value, style: type.strong()),
              ],
            )
          : Row(
              children: [
                Text(label, style: type.small()),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(value, style: type.strong(), textAlign: TextAlign.end),
                ),
              ],
            ),
    );
  }
}

/// English or Arabic, each language's name in its own script and font.
class _LanguageChoice extends StatelessWidget {
  const _LanguageChoice(this.language, {required this.onChanged});

  final String language;
  final void Function(String language) onChanged;

  @override
  Widget build(BuildContext context) => SegmentedButton<String>(
    showSelectedIcon: false,
    segments: [
      ButtonSegment(
        value: 'en',
        label: Text('English', style: const AppType('en').body()),
      ),
      ButtonSegment(
        value: 'ar',
        label: Text('العربية', style: const AppType('ar').body()),
      ),
    ],
    selected: {language},
    onSelectionChanged: (value) => onChanged(value.first),
    style: SegmentedButton.styleFrom(
      selectedBackgroundColor: Palette.brandTint,
      selectedForegroundColor: Palette.brandText,
      side: BorderSide(color: Palette.border),
    ),
  );
}

class _AppearanceChoice extends StatelessWidget {
  const _AppearanceChoice(this.appearance, {required this.onChanged});

  final String appearance;
  final void Function(String appearance) onChanged;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    return SegmentedButton<String>(
      showSelectedIcon: false,
      segments: [
        ButtonSegment(value: 'light', icon: const Icon(Icons.light_mode_outlined), label: Text(s.appearanceLight)),
        ButtonSegment(value: 'dark', icon: const Icon(Icons.dark_mode_outlined), label: Text(s.appearanceDark)),
        ButtonSegment(
          value: 'system',
          icon: const Icon(Icons.brightness_auto_outlined),
          label: Text(s.appearanceSystem),
        ),
      ],
      selected: {appearance},
      onSelectionChanged: (value) => onChanged(value.first),
      style: SegmentedButton.styleFrom(
        selectedBackgroundColor: Palette.brandTint,
        selectedForegroundColor: Palette.brandText,
        foregroundColor: Palette.ink,
        side: BorderSide(color: Palette.border),
        textStyle: app.type.small(),
      ),
    );
  }
}
