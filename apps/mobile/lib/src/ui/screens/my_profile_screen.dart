import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../api/work_api.dart';
import '../../app/app_state.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';

/// My profile, as HR keeps it today, in four tabs under the name card (owner, 28 Dec 2026: "as tabs
/// or cards, not listed"): Personal (contact details, address, emergency contacts), Job (grade,
/// contract type, joining date, time with the company), Bank (the salary account) and Background
/// (education, experience, certificates). Read only on the phone: changes go through HR.
///
/// The API sends only this narrow self-view (never an identifier, a note or an internal id), and
/// the screen is kept out of screenshots and the app switcher while it is open.
class MyProfileScreen extends StatefulWidget {
  const MyProfileScreen({super.key});

  @override
  State<MyProfileScreen> createState() => _MyProfileScreenState();
}

enum _Tab { personal, job, bank, background }

class _MyProfileScreenState extends State<MyProfileScreen> {
  _Tab _tab = _Tab.personal;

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
    final lang = app.language;
    final name = profile.legalName.inLanguage(lang) ?? '';
    final preferred = profile.preferredName.inLanguage(lang);
    String history(OwnHistory row) => [
      row.organizationName.inLanguage(lang),
      row.fieldOfStudy.inLanguage(lang),
      _years(row.fromDate, row.toDate),
    ].whereType<String>().where((t) => t.isNotEmpty).join(' · ');
    final job = profile.job ?? const OwnJob();
    final joined = job.joinedOn;
    final service = joined == null ? null : serviceSince(joined, DateTime.now());
    return [
      _Hero(
        name: name,
        preferred: preferred != null && preferred != name ? s.knownAs(preferred) : null,
        number: profile.personNumber,
        since: joined == null ? null : s.sinceDate(app.formats.shortDate(joined)),
        facts: [
          if (job.grade.inLanguage(lang) != null) (s.grade, job.grade.inLanguage(lang)!),
          if (service != null) (s.withTheCompany, s.serviceLength(service.$1, service.$2)),
        ],
      ),
      _Tabs(
        selected: _tab,
        labels: {
          _Tab.personal: s.profileTabPersonal,
          _Tab.job: s.profileTabJob,
          _Tab.bank: s.profileTabBank,
          _Tab.background: s.profileTabBackground,
        },
        onChanged: (tab) => setState(() => _tab = tab),
      ),
      ...switch (_tab) {
        _Tab.personal => _personal(app, profile),
        _Tab.job => [_job(app, profile.job ?? const OwnJob())],
        _Tab.bank => [_bankTab(app)],
        _Tab.background => _background(app, profile, history),
      },
      Note(s.profileChangesByHr),
    ];
  }

  List<Widget> _personal(AppState app, OwnProfile profile) {
    final s = app.s;
    final lang = app.language;
    return [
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
    ];
  }

  List<Widget> _background(AppState app, OwnProfile profile, String Function(OwnHistory) history) {
    final s = app.s;
    final lang = app.language;
    return [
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
    ];
  }

  Widget _bankTab(AppState app) => Loader<OwnBankAccount>(
    load: () => app.api.get('/me/payroll/bank-account', OwnBankAccount.from),
    builder: (context, result, reload) => switch (result) {
      null => const Skeleton(),
      ApiOk(:final value) when value.recorded => _bank(app, value),
      ApiOk() => StatusPanel(message: app.s.noBankAccount),
      _ => StatusPanel(message: problemText(app, result), onRetry: reload),
    },
  );

  Widget _job(AppState app, OwnJob job) {
    final s = app.s;
    final lang = app.language;
    final grade = job.grade.inLanguage(lang);
    final joined = job.joinedOn;
    final service = joined == null ? null : serviceSince(joined, DateTime.now());
    return _Section(
      title: s.myJob,
      icon: Icons.badge_outlined,
      empty: grade == null && job.contractTypeCode == null && joined == null,
      children: [
        if (grade != null)
          _Row(icon: Icons.military_tech_outlined, title: s.grade, detail: '', badge: grade, badgeTone: PillTone.info),
        if (job.contractTypeCode != null)
          _Row(
            icon: Icons.description_outlined,
            title: s.contractType,
            detail: s.contractTypeName(job.contractTypeCode!),
          ),
        if (joined != null) _Row(icon: Icons.event_outlined, title: s.joinedOn, detail: app.formats.shortDate(joined)),
        if (service != null)
          _Row(
            icon: Icons.hourglass_bottom_outlined,
            title: s.withTheCompany,
            detail: s.serviceLength(service.$1, service.$2),
          ),
      ],
    );
  }

  Widget _bank(AppState app, OwnBankAccount bank) {
    final s = app.s;
    final type = app.type;
    final white = Palette.onBand;
    final soft = Palette.onBandMuted;
    Widget label(String text) => Text(text, style: type.small(color: soft));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SizedBox(height: 14),
        ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 200),
          child: Container(
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(22),
              gradient: LinearGradient(
                begin: AlignmentDirectional.topStart,
                end: AlignmentDirectional.bottomEnd,
                colors: [Palette.band, Palette.brand],
              ),
              border: Border.all(color: Palette.onBand.withValues(alpha: 0.08)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Icon(Icons.account_balance, color: white, size: 22),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(bank.bankName ?? s.bankAccount, style: type.title(color: white)),
                    ),
                    if (bank.branchName != null) Text(bank.branchName!, style: type.small(color: soft)),
                  ],
                ),
                const SizedBox(height: 26),
                if (bank.iban != null) ...[
                  label(s.iban),
                  const SizedBox(height: 4),
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: AlignmentDirectional.centerStart,
                    child: Text(
                      groupIban(bank.iban!),
                      textDirection: TextDirection.ltr,
                      style: type
                          .body(color: white, weight: FontWeight.w600)
                          .copyWith(letterSpacing: 0.6, fontSize: 15),
                    ),
                  ),
                ],
                const SizedBox(height: 26),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    if (bank.accountHolder != null)
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            label(s.accountHolder),
                            Text(
                              bank.accountHolder!,
                              style: type.body(color: white, weight: FontWeight.w600),
                            ),
                          ],
                        ),
                      ),
                    if (bank.accountNumber != null)
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          label(s.accountNumber),
                          Text(
                            bank.accountNumber!,
                            textDirection: TextDirection.ltr,
                            style: type.body(color: white, weight: FontWeight.w600),
                          ),
                        ],
                      ),
                  ],
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        Row(
          children: [
            Icon(Icons.lock_outline, size: 16, color: Palette.muted),
            const SizedBox(width: 6),
            Expanded(child: Text(s.salaryPaidHere, style: app.type.small())),
          ],
        ),
      ],
    );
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

/// The person at the top: photo, name, joining date and the job facts as glass chips.
class _Hero extends StatelessWidget {
  const _Hero({
    required this.name,
    required this.preferred,
    required this.number,
    required this.since,
    required this.facts,
  });

  final String name;
  final String? preferred;
  final String? number;
  final String? since;
  final List<(String, String)> facts;

  @override
  Widget build(BuildContext context) {
    final type = AppScope.of(context).type;
    final white = Palette.onBand;
    final soft = Palette.onBandMuted;
    return Container(
      padding: const EdgeInsets.fromLTRB(18, 20, 18, 18),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(24),
        gradient: LinearGradient(
          begin: AlignmentDirectional.topStart,
          end: AlignmentDirectional.bottomEnd,
          colors: [Palette.band, Palette.brand],
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(3),
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  border: Border.all(color: white.withValues(alpha: 0.6), width: 2),
                ),
                child: OwnAvatar(name, size: 60),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(name, style: type.heading(color: white)),
                    if (preferred != null) Text(preferred!, style: type.small(color: soft)),
                    const SizedBox(height: 2),
                    Text([?number, ?since].join('  ·  '), style: type.small(color: soft)),
                  ],
                ),
              ),
            ],
          ),
          if (facts.isNotEmpty) ...[
            const SizedBox(height: 18),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                for (var i = 0; i < facts.length; i++) ...[
                  if (i > 0) const SizedBox(width: 8),
                  Expanded(
                    flex: i == 0 ? 2 : 3,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                      decoration: BoxDecoration(
                        color: white.withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: white.withValues(alpha: 0.16)),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            facts[i].$1,
                            style: type.small(color: soft),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                          const SizedBox(height: 2),
                          Text(
                            facts[i].$2,
                            style: type.body(color: white, weight: FontWeight.w700),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ],
        ],
      ),
    );
  }
}

/// The four profile tabs, one row of equal pills that fits a phone in either language.
class _Tabs extends StatelessWidget {
  const _Tabs({required this.selected, required this.labels, required this.onChanged});

  final _Tab selected;
  final Map<_Tab, String> labels;
  final void Function(_Tab tab) onChanged;

  @override
  Widget build(BuildContext context) {
    final type = AppScope.of(context).type;
    return Padding(
      padding: const EdgeInsets.only(top: 14),
      child: Container(
        padding: const EdgeInsets.all(4),
        decoration: BoxDecoration(
          color: Palette.card,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: Palette.hairline),
        ),
        child: Row(
          children: [
            for (final tab in _Tab.values)
              Expanded(
                child: Semantics(
                  selected: tab == selected,
                  button: true,
                  child: InkWell(
                    borderRadius: BorderRadius.circular(10),
                    onTap: () => onChanged(tab),
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 160),
                      padding: const EdgeInsets.symmetric(vertical: 10),
                      decoration: BoxDecoration(
                        color: tab == selected ? Palette.brandTint : Colors.transparent,
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Text(
                        labels[tab]!,
                        textAlign: TextAlign.center,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: type.small(
                          color: tab == selected ? Palette.brandText : Palette.muted,
                          weight: tab == selected ? FontWeight.w600 : FontWeight.w500,
                        ),
                      ),
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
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
                      if (i > 0) Divider(height: 1, color: Palette.hairline),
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

  /// An account number or IBAN reads left to right in Arabic too.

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

/// Whole years and months from [joinedOn] (`yyyy-mm-dd`) to [today]; null for a date not yet come.
(int, int)? serviceSince(String joinedOn, DateTime today) {
  final start = DateTime.tryParse(joinedOn);
  if (start == null) return null;
  var months = (today.year - start.year) * 12 + today.month - start.month;
  if (today.day < start.day) months -= 1;
  if (months < 0) return null;
  return (months ~/ 12, months % 12);
}

/// "JO94 CBJO 0010 0000 0000 0131 0003 02": an IBAN in groups of four, as banks print it.
String groupIban(String iban) {
  final plain = iban.replaceAll(' ', '');
  final groups = <String>[];
  for (var i = 0; i < plain.length; i += 4) {
    groups.add(plain.substring(i, i + 4 > plain.length ? plain.length : i + 4));
  }
  return groups.join(' ');
}
