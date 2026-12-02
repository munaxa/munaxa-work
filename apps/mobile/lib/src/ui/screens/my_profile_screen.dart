import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../api/work_api.dart';
import '../../app/app_state.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';

/// My profile, as HR keeps it today: contact details, address, emergency contacts, education,
/// experience and certificates. Read only on the phone: changes go through HR.
///
/// The API sends only this narrow self-view (never an identifier, a note or an internal id), and
/// the screen is kept out of screenshots and the app switcher while it is open.
class MyProfileScreen extends StatefulWidget {
  const MyProfileScreen({super.key});

  @override
  State<MyProfileScreen> createState() => _MyProfileScreenState();
}

class _MyProfileScreenState extends State<MyProfileScreen> {
  @override
  void initState() {
    super.initState();
    SecureScreen.set(true);
  }

  @override
  void dispose() {
    SecureScreen.set(false);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    return Loader<OwnProfile>(
      load: () => app.api.get('/me/profile', OwnProfile.from),
      builder: (context, result, reload) => SubPage(
        title: s.myProfile,
        onRefresh: reload,
        children: switch (result) {
          null => [const Skeleton()],
          ApiOk(:final value) when !value.linked => [StatusPanel(message: s.profileNotLinked)],
          ApiOk(:final value) => _sections(app, value),
          _ => [StatusPanel(message: problemText(app, result), onRetry: reload)],
        },
      ),
    );
  }

  List<Widget> _sections(AppState app, OwnProfile profile) {
    final s = app.s;
    final type = app.type;
    final lang = app.language;
    final name = profile.legalName.inLanguage(lang) ?? '';
    final preferred = profile.preferredName.inLanguage(lang);
    String history(OwnHistory row) => [
      row.organizationName.inLanguage(lang),
      row.fieldOfStudy.inLanguage(lang),
      _years(row.fromDate, row.toDate),
    ].whereType<String>().where((t) => t.isNotEmpty).join(' · ');
    return [
      CardBox(
        child: Row(
          children: [
            Initials(name, size: 52),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(name, style: type.heading()),
                  if (preferred != null && preferred != name) Text(s.knownAs(preferred), style: type.small()),
                  if (profile.personNumber != null)
                    Text(profile.personNumber!, style: type.small(), textDirection: TextDirection.ltr),
                ],
              ),
            ),
          ],
        ),
      ),
      _Section(
        title: s.contactDetails,
        icon: Icons.contact_phone_outlined,
        empty: profile.contacts.isEmpty,
        children: [
          for (final contact in profile.contacts)
            _Row(
              icon: _channelIcon(contact.channel),
              title: contact.value,
              detail: [
                s.channel(contact.channel),
                s.contactPurpose(contact.purpose),
              ].where((t) => t.isNotEmpty).join(' · '),
              badge: contact.primary ? s.mainContact : null,
              ltrTitle: true,
            ),
        ],
      ),
      _Section(
        title: s.address,
        icon: Icons.home_outlined,
        empty: profile.addresses.isEmpty,
        children: [
          for (final address in profile.addresses)
            _Row(
              icon: Icons.place_outlined,
              title: [
                ...address.lines.map((l) => l.inLanguage(lang)).whereType<String>(),
              ].join(app.s.isArabic ? '، ' : ', '),
              detail: [
                address.city.inLanguage(lang),
                address.region.inLanguage(lang),
                address.postalCode,
                s.country(address.countryCode),
              ].whereType<String>().where((t) => t.isNotEmpty).join(app.s.isArabic ? '، ' : ', '),
              badge: s.addressKind(address.kind),
            ),
        ],
      ),
      _Section(
        title: s.emergencyContacts,
        icon: Icons.emergency_outlined,
        empty: profile.emergencyContacts.isEmpty,
        children: [
          for (final contact in profile.emergencyContacts)
            _Row(
              icon: Icons.person_outline,
              title: contact.name.inLanguage(lang) ?? '',
              detail: [
                s.relationship(contact.relationshipCode),
                contact.telephone,
                ?contact.alternateTelephone,
                ?contact.email,
              ].join(' · '),
            ),
        ],
      ),
      _Section(
        title: s.education,
        icon: Icons.school_outlined,
        empty: profile.education.isEmpty,
        children: [
          for (final row in profile.education)
            _Row(icon: Icons.school_outlined, title: row.title.inLanguage(lang) ?? '', detail: history(row)),
        ],
      ),
      if (profile.experience.isNotEmpty)
        _Section(
          title: s.experience,
          icon: Icons.work_outline,
          empty: false,
          children: [
            for (final row in profile.experience)
              _Row(icon: Icons.work_outline, title: row.title.inLanguage(lang) ?? '', detail: history(row)),
          ],
        ),
      _Section(
        title: s.certificates,
        icon: Icons.workspace_premium_outlined,
        empty: profile.certificates.isEmpty,
        children: [for (final row in profile.certificates) _certificate(app, row)],
      ),
      Note(s.profileChangesByHr),
    ];
  }

  Widget _certificate(AppState app, OwnHistory row) {
    final s = app.s;
    final expires = row.expiresOn;
    final date = expires == null ? null : DateTime.tryParse(expires);
    final now = DateTime.now();
    final expired = date != null && date.isBefore(DateTime(now.year, now.month, now.day));
    final soon = date != null && !expired && date.difference(now).inDays <= 60;
    return _Row(
      icon: Icons.workspace_premium_outlined,
      title: row.title.inLanguage(app.language) ?? '',
      detail: [
        row.organizationName.inLanguage(app.language),
        if (expires != null) s.expiresOn(app.formats.shortDate(expires)),
      ].whereType<String>().join(' · '),
      badge: expired ? s.expired : (soon ? s.expiresSoon : null),
      badgeTone: expired ? PillTone.danger : PillTone.wait,
    );
  }

  static String? _years(String? from, String? to) {
    String? year(String? date) => date == null || date.length < 4 ? null : date.substring(0, 4);
    final a = year(from), b = year(to);
    if (a == null) return b;
    if (b == null || a == b) return a;
    return '$a–$b';
  }

  static IconData _channelIcon(String channel) => switch (channel) {
    'email' => Icons.mail_outline,
    'mobile' => Icons.smartphone,
    _ => Icons.call_outlined,
  };
}

class _Section extends StatelessWidget {
  const _Section({required this.title, required this.icon, required this.empty, required this.children});

  final String title;
  final IconData icon;
  final bool empty;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionTitle(title),
        CardBox(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
          child: empty
              ? Padding(
                  padding: const EdgeInsets.symmetric(vertical: 10),
                  child: Text(app.s.nothingRecorded, style: app.type.small()),
                )
              : Column(
                  children: [
                    for (var i = 0; i < children.length; i++) ...[
                      if (i > 0) const Divider(height: 1, color: Palette.hairline),
                      children[i],
                    ],
                  ],
                ),
        ),
      ],
    );
  }
}

class _Row extends StatelessWidget {
  const _Row({
    required this.icon,
    required this.title,
    required this.detail,
    this.badge,
    this.badgeTone = PillTone.neutral,
    this.ltrTitle = false,
  });

  final IconData icon;
  final String title;
  final String detail;
  final String? badge;
  final PillTone badgeTone;

  /// An address or number reads left to right in Arabic too.
  final bool ltrTitle;

  @override
  Widget build(BuildContext context) {
    final type = AppScope.of(context).type;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 10),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(top: 2),
            child: Icon(icon, size: 20, color: Palette.brand),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: SideBySide(
              crossAxisAlignment: CrossAxisAlignment.start,
              main: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(title, style: type.strong(), textDirection: ltrTitle ? TextDirection.ltr : null),
                  if (detail.isNotEmpty) Text(detail, style: type.small()),
                ],
              ),
              trailing: badge == null ? const SizedBox.shrink() : Pill(badge!, tone: badgeTone),
            ),
          ),
        ],
      ),
    );
  }
}
