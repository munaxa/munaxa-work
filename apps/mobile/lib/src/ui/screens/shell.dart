import 'package:flutter/material.dart';

import '../../theme/theme.dart';
import '../widgets/common.dart';
import 'announcements_screen.dart';
import 'missed_punches_screen.dart';
import 'home_screen.dart';
import 'leave_screen.dart';
import 'me_screen.dart';
import 'passkeys_screen.dart';
import 'pay_screen.dart';
import 'team_screen.dart';
import '../../app/app_state.dart';

/// The signed-in app: five tabs at the bottom (Team only for someone with direct reports).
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
    final tabs = [
      ('home', Icons.home_outlined, Icons.home, s.tabHome),
      ('leave', Icons.event_outlined, Icons.event, s.tabLeave),
      ('pay', Icons.receipt_long_outlined, Icons.receipt_long, s.tabPay),
      if (app.canSeeTeam) ('team', Icons.groups_outlined, Icons.groups, s.tabTeam),
      ('me', Icons.person_outline, Icons.person, s.tabMe),
    ];
    final index = tabs.indexWhere((t) => t.$1 == _tab).clamp(0, tabs.length - 1);
    final current = tabs[index].$1;
    return Scaffold(
      // A short cross-fade between tabs; none when the phone asks for less motion.
      body: AnimatedSwitcher(
        duration: MediaQuery.disableAnimationsOf(context) ? Duration.zero : const Duration(milliseconds: 180),
        child: KeyedSubtree(
          key: ValueKey(current),
          child: switch (current) {
            'leave' => const LeaveScreen(),
            'pay' => const PayScreen(),
            'team' => const TeamScreen(),
            'me' => const MeScreen(),
            _ => HomeScreen(openTab: (tab) => setState(() => _tab = tab)),
          },
        ),
      ),
      bottomNavigationBar: DecoratedBox(
        decoration: BoxDecoration(
          border: Border(top: BorderSide(color: Palette.hairline)),
        ),
        child: NavigationBar(
          selectedIndex: index,
          onDestinationSelected: (i) => setState(() => _tab = tabs[i].$1),
          destinations: [
            for (final t in tabs)
              NavigationDestination(
                icon: _withCount(app, t.$1, Icon(t.$2)),
                selectedIcon: _withCount(app, t.$1, Icon(t.$3)),
                label: t.$4,
              ),
          ],
        ),
      ),
    );
  }

  /// The Team tab carries the number of requests and claims waiting for my answer (owner, 8 Dec
  /// 2026); no number when nothing waits.
  Widget _withCount(AppState app, String tab, Widget icon) {
    final count = tab == 'team' ? app.waiting.length : 0;
    return Badge(
      isLabelVisible: count > 0,
      label: Text(count > 99 ? '99+' : '$count'),
      backgroundColor: Palette.count,
      textColor: Palette.onCount,
      child: Semantics(label: count > 0 ? AppScope.read(context).s.waitingForYou(count) : null, child: icon),
    );
  }
}
