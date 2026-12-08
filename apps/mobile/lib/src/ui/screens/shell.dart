import 'package:flutter/material.dart';

import '../../theme/theme.dart';
import '../widgets/common.dart';
import 'home_screen.dart';
import 'leave_screen.dart';
import 'me_screen.dart';
import 'pay_screen.dart';
import 'team_screen.dart';

/// The signed-in app: five tabs at the bottom (Team only for someone with direct reports).
class Shell extends StatefulWidget {
  const Shell({super.key});

  @override
  State<Shell> createState() => _ShellState();
}

class _ShellState extends State<Shell> {
  String _tab = 'home';

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    // A tapped notification opens its tab: Team for an approval, Leave for one's own request.
    final requested = app.takeOpenTab();
    if (requested != null) _tab = requested;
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
              NavigationDestination(icon: Icon(t.$2), selectedIcon: Icon(t.$3), label: t.$4),
          ],
        ),
      ),
    );
  }
}
