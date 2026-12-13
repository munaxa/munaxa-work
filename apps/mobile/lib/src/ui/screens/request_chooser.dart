import 'package:flutter/material.dart';

import '../../theme/theme.dart';
import '../widgets/common.dart';

/// What the "New request" button on the Leave tab offers (owner, 13 Dec 2026): leave in days,
/// leave in hours, overtime and a reimbursement, each on its own. Returns the one chosen.
enum RequestKind { leave, hourlyLeave, overtime, reimbursement }

Future<RequestKind?> showRequestChooser(BuildContext context, {required Set<RequestKind> offered}) =>
    showModalBottomSheet<RequestKind>(
      context: context,
      useSafeArea: true,
      backgroundColor: Palette.page,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
      builder: (_) => _RequestChooser(offered: offered),
    );

class _RequestChooser extends StatelessWidget {
  const _RequestChooser({required this.offered});

  final Set<RequestKind> offered;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;
    Widget option(RequestKind kind, IconData icon, String title, String hint) => offered.contains(kind)
        ? Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: Material(
              color: Palette.card,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14),
                side: BorderSide(color: Palette.border),
              ),
              child: InkWell(
                borderRadius: BorderRadius.circular(14),
                onTap: () => Navigator.of(context).pop(kind),
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Row(
                    children: [
                      Container(
                        width: 40,
                        height: 40,
                        decoration: BoxDecoration(color: Palette.brandTint, borderRadius: BorderRadius.circular(10)),
                        child: Icon(icon, color: Palette.brandText),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(title, style: type.strong()),
                            const SizedBox(height: 2),
                            Text(hint, style: type.small(color: Palette.muted)),
                          ],
                        ),
                      ),
                      Icon(
                        Directionality.of(context) == TextDirection.rtl ? Icons.chevron_left : Icons.chevron_right,
                        color: Palette.brand,
                      ),
                    ],
                  ),
                ),
              ),
            ),
          )
        : const SizedBox.shrink();

    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(20, 12, 20, 24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Center(
            child: Container(
              width: 40,
              height: 4,
              decoration: BoxDecoration(color: Palette.border, borderRadius: BorderRadius.circular(2)),
            ),
          ),
          const SizedBox(height: 16),
          Semantics(header: true, child: Text(s.whatToAskFor, style: type.title())),
          const SizedBox(height: 14),
          option(RequestKind.leave, Icons.beach_access_outlined, s.leaveTitle, s.leaveChoiceHint),
          option(RequestKind.hourlyLeave, Icons.schedule_outlined, s.hourlyLeave, s.hourlyChoiceHint),
          option(RequestKind.overtime, Icons.more_time, s.overtime, s.overtimeChoiceHint),
          if (offered.contains(RequestKind.reimbursement)) ...[
            Padding(
              padding: const EdgeInsets.only(top: 6, bottom: 8),
              child: Text(s.money.toUpperCase(), style: type.tiny(color: Palette.muted)),
            ),
            option(RequestKind.reimbursement, Icons.receipt_long_outlined, s.reimbursement, s.reimbursementChoiceHint),
          ],
        ],
      ),
    );
  }
}
