import 'package:flutter/material.dart';

import '../../app/app_state.dart';
import '../../app/push.dart';
import '../../theme/theme.dart';

/// A push notification that arrived while the app was open (Work ADR-0089), shown at the top until
/// it is opened or dismissed. The phone shows a push itself only while the app is closed.
class PushBanner extends StatelessWidget {
  const PushBanner({super.key, required this.app});

  final AppState app;

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<ForegroundPush?>(
      valueListenable: app.foregroundPush,
      builder: (context, push, _) {
        if (push == null || push.title.isEmpty) return const SizedBox.shrink();
        final s = app.s;
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Material(
              elevation: 6,
              borderRadius: BorderRadius.circular(16),
              color: Colors.white,
              child: Padding(
                padding: const EdgeInsetsDirectional.fromSTEB(16, 12, 8, 8),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Row(
                      children: [
                        const Icon(Icons.notifications_active_outlined, color: Palette.brand, size: 20),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(push.title, style: Theme.of(context).textTheme.titleSmall),
                        ),
                      ],
                    ),
                    if (push.body.isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Text(push.body, style: Theme.of(context).textTheme.bodyMedium),
                    ],
                    Row(
                      mainAxisAlignment: MainAxisAlignment.end,
                      children: [
                        TextButton(
                          onPressed: () => app.foregroundPush.value = null,
                          child: Text(s.pushDismiss),
                        ),
                        TextButton(onPressed: app.openForegroundPush, child: Text(s.pushOpen)),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}
