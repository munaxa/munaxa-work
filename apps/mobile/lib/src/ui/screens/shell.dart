import 'package:flutter/material.dart';

import '../../theme/theme.dart';
import '../widgets/common.dart';
import '../widgets/time_card.dart';
import 'announcements_screen.dart';
import 'missed_punches_screen.dart';
import 'home_screen.dart';
import 'leave_screen.dart';
import 'me_screen.dart';
import 'passkeys_screen.dart';
import 'pay_screen.dart';
import 'team_screen.dart';

/// The signed-in app: Home, Leave, Pay, Team (only for someone with direct reports) and You.
class Shell extends StatefulWidget {
  const Shell({super.key});

  @override
  State<Shell> createState() => _ShellState();
}

class _ShellState extends State<Shell> {
  String _tab = 'home';
  late final ValueNotifier<int> _freshness;

  @override
  void initState() {
    super.initState();
    _freshness = AppScope.read(context).freshness..addListener(_refreshWaiting);
    WidgetsBinding.instance.addPostFrameCallback((_) => _offerPasskey());
  }

  /// Where "Not now" keeps the date the offer may come back (on this phone only).
  static const passkeyOfferKey = 'passkey-offer-after';

  /// Owner rule 4 (14 Dec 2026): after a sign-in with the password, offer a passkey once on this
  /// phone. "Not now" asks again in 30 days; nothing is asked of somebody who already has one.
  Future<void> _offerPasskey() async {
    final app = AppScope.read(context);
    final session = app.session;
    if (!session.offerPasskey) return;
    session.offerPasskey = false;
    if (!session.passkeys.inApp) return;
    final after = DateTime.tryParse(await session.store.preference(passkeyOfferKey) ?? '');
    if (after != null && DateTime.now().isBefore(after)) return;
    final held = await session.withAccessToken((token) => session.identity.passkeys(token));
    final list = held.body['passkeys'];
    if (!held.ok || list is! List || list.isNotEmpty) return;
    if (!mounted) return;
    final s = app.s;
    final add = await showModalBottomSheet<bool>(
      context: context,
      builder: (context) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 20, 20, 12),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Icon(Icons.fingerprint, size: 40, color: Palette.brand),
              const SizedBox(height: 12),
              Text(s.offerPasskeyTitle, style: app.type.heading(), textAlign: TextAlign.center),
              const SizedBox(height: 8),
              Text(s.offerPasskeyBody, style: app.type.body(), textAlign: TextAlign.center),
              const SizedBox(height: 16),
              FilledButton(onPressed: () => Navigator.of(context).pop(true), child: Text(s.addPasskey)),
              TextButton(onPressed: () => Navigator.of(context).pop(false), child: Text(s.notNow)),
            ],
          ),
        ),
      ),
    );
    if (add != true) {
      await session.store.setPreference(
        passkeyOfferKey,
        DateTime.now().add(const Duration(days: 30)).toUtc().toIso8601String(),
      );
      return;
    }
    final error = await addPasskeyOnThisPhone(app);
    if (!mounted) return;
    if (error == 'passkey_cancelled') return;
    showToast(context, error == null ? s.passkeyAdded : s.passkeyError(error));
  }

  @override
  void dispose() {
    _freshness.removeListener(_refreshWaiting);
    super.dispose();
  }

  /// Home and My team read the waiting list themselves; on the other tabs a notification or coming
  /// back to the app still brings the Team tab's number and the app icon up to date.
  void _refreshWaiting() {
    final app = AppScope.read(context);
    if (app.canSeeTeam && _tab != 'home' && _tab != 'team') TeamData.load(app);
  }

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    // A tapped notification opens its tab: Team for an approval, Leave for one's own request,
    // the announcements for an announcement.
    final requested = app.takeOpenTab();
    if (requested == 'announcements') {
      // Home underneath, the announcements on top, so Back lands on Home.
      _tab = 'home';
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) openAnnouncements(context);
      });
    } else if (requested == 'missed-punches') {
      _tab = 'home';
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) {
          Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const MissedPunchesScreen()));
        }
      });
    } else if (requested != null) {
      _tab = requested;
    }
    // You, with my photo, is the last tab (owner, 16 Dec 2026: in place of the picture at the top
    // right). In Arabic the bar runs the other way, so it sits at the left end.
    final name = app.profile?.displayName.inLanguage(app.language) ?? app.me?.employment?.name.inLanguage(app.language) ?? '';
    final tabs = [
      ('home', Icons.home_outlined, Icons.home_rounded, s.tabHome),
      ('leave', Icons.event_outlined, Icons.event_rounded, s.tabLeave),
      ('pay', Icons.receipt_long_outlined, Icons.receipt_long_rounded, s.tabPay),
      if (app.canSeeTeam) ('team', Icons.groups_outlined, Icons.groups_rounded, s.tabTeam),
      ('me', Icons.person_outline, Icons.person, s.tabYou),
    ];
    final index = tabs.indexWhere((t) => t.$1 == _tab).clamp(0, tabs.length - 1);
    final current = tabs[index].$1;
    final waiting = app.waiting.length;
    return Scaffold(
      // The page runs under the glass bar, so it shows through.
      extendBody: true,
      // Tabs switch at once, as on iPhone, with no cross-fade: during a fade the old tab's map
      // could stay drawn on top on some phones (owner test, 16 Dec 2026).
      body: KeyedSubtree(
        key: ValueKey(current),
        child: switch (current) {
          'leave' => const LeaveScreen(),
          'pay' => const PayScreen(),
          'team' => const TeamScreen(),
          'me' => const MeScreen(),
          _ => HomeScreen(openTab: (tab) => setState(() => _tab = tab)),
        },
      ),
      bottomNavigationBar: GlassTabBar(
        selected: index,
        onSelect: (i) => setState(() => _tab = tabs[i].$1),
        items: [
          for (final t in tabs)
            GlassTab(
              id: t.$1,
              icon: t.$2,
              selectedIcon: t.$3,
              label: t.$4,
              // The Team tab carries the number of requests and claims waiting for my answer
              // (owner, 8 Dec 2026); no number when nothing waits.
              count: t.$1 == 'team' ? waiting : 0,
              countLabel: t.$1 == 'team' && waiting > 0 ? s.waitingForYou(waiting) : null,
              picture: t.$1 == 'me' && name.isNotEmpty ? OwnAvatar(name, size: 21) : null,
            ),
        ],
      ),
    );
  }
}
