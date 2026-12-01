import 'package:flutter/material.dart';

import '../../theme/theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';

/// In front of everything while the app lock is on and the phone has not checked the person yet.
class LockScreen extends StatefulWidget {
  const LockScreen({super.key});

  @override
  State<LockScreen> createState() => _LockScreenState();
}

class _LockScreenState extends State<LockScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) AppScope.read(context).unlock();
    });
  }

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    return Scaffold(
      backgroundColor: Palette.band,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const MunaxaWorkLogo(height: 32),
              const Spacer(),
              const Icon(Icons.fingerprint, color: Palette.onBand, size: 56),
              const SizedBox(height: 16),
              Text(
                app.s.lockedTitle,
                style: app.type.title(color: Palette.onBand),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 8),
              Text(
                app.s.lockedBody,
                style: app.type.body(color: Palette.onBandMuted),
                textAlign: TextAlign.center,
              ),
              const Spacer(),
              FilledButton.icon(
                onPressed: app.unlock,
                icon: const Icon(Icons.fingerprint),
                style: FilledButton.styleFrom(
                  backgroundColor: Palette.card,
                  foregroundColor: Palette.band,
                  textStyle: app.type.button(color: Palette.band),
                ),
                label: Text(app.s.unlock),
              ),
              const SizedBox(height: 8),
              TextButton(
                onPressed: app.signOut,
                style: TextButton.styleFrom(foregroundColor: Palette.onBandMuted),
                // Forgets this phone's session and returns to the password sign-in.
                child: Text(app.s.usePasswordInstead),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
