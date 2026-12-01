import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../theme/theme.dart';
import '../widgets/common.dart';

const appVersion = String.fromEnvironment('MUNAXA_APP_VERSION', defaultValue: '1.0.0');

/// Who I am here, and this phone's settings.
class MeScreen extends StatelessWidget {
  const MeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;
    final me = app.me;
    final name =
        app.profile?.displayName.inLanguage(app.language) ??
        me?.employment?.name.inLanguage(app.language) ??
        '';
    final company = app.profile?.organizationName.inLanguage(app.language);
    final manager = me?.manager?.name.inLanguage(app.language);
    final number = me?.employment?.number;
    return PlainPage(
      title: s.tabMe,
      onRefresh: app.loadProfile,
      children: [
        CardBox(
          child: Row(
            children: [
              Initials(name, size: 56),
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
              const Divider(height: 1, color: Palette.hairline),
              ListTile(
                leading: const Icon(Icons.key_outlined, color: Palette.brand),
                title: Text(s.recoveryCodes, style: type.body()),
                trailing: const Icon(Icons.open_in_new, size: 18, color: Palette.muted),
                onTap: () => launchUrl(
                  app.config.recoveryCodesUri(app.language),
                  mode: LaunchMode.externalApplication,
                ),
              ),
              const Divider(height: 1, color: Palette.hairline),
              SwitchListTile(
                secondary: const Icon(Icons.fingerprint, color: Palette.brand),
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
          icon: const Icon(Icons.logout, color: Palette.danger),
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
      ],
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
      selectedForegroundColor: Palette.brand,
      side: const BorderSide(color: Palette.border),
    ),
  );
}
