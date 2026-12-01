import 'package:flutter/material.dart';

import '../../theme/theme.dart';
import '../widgets/common.dart';

/// Signed in, but this account is in no Work company (or the first answer did not come).
class NoCompanyScreen extends StatelessWidget {
  const NoCompanyScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final failed = !app.noCompany;
    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Spacer(),
              Icon(
                failed ? Icons.cloud_off_outlined : Icons.apartment_outlined,
                size: 44,
                color: Palette.brand,
              ),
              const SizedBox(height: 16),
              Text(
                failed ? app.s.offline : app.s.noCompany,
                style: app.type.body(),
                textAlign: TextAlign.center,
              ),
              const Spacer(),
              FilledButton(onPressed: app.loadProfile, child: Text(app.s.tryAgain)),
              const SizedBox(height: 10),
              OutlinedButton(onPressed: app.signOut, child: Text(app.s.signOut)),
            ],
          ),
        ),
      ),
    );
  }
}
