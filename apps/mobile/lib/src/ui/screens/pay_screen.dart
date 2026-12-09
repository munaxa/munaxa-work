import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../api/work_api.dart';
import '../../app/app_state.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';
import 'loans_section.dart';
import 'payslip_screen.dart';

/// My payslips: the latest one large, the earlier ones below, then my loans. Kept out of screenshots.
class PayScreen extends StatefulWidget {
  const PayScreen({super.key});

  @override
  State<PayScreen> createState() => _PayScreenState();
}

class _PayScreenState extends State<PayScreen> {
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
    return Loader<List<Payslip>>(
      load: () => app.api.get('/me/payroll/payslips', Payslip.list, query: {'size': '24'}),
      builder: (context, result, reload) => PlainPage(
        title: app.s.payTitle,
        onRefresh: reload,
        children: switch (result) {
          null => [const Skeleton()],
          ApiOk(:final value) when value.isEmpty => [
            StatusPanel(message: app.s.noPayslips, icon: Icons.receipt_long_outlined),
            const LoansSection(),
          ],
          ApiOk(:final value) => _list(context, app, value),
          _ => [StatusPanel(message: problemText(app, result), onRetry: reload)],
        },
      ),
    );
  }

  List<Widget> _list(BuildContext context, AppState app, List<Payslip> slips) {
    final s = app.s;
    final f = app.formats;
    final type = app.type;
    final latest = slips.first;
    void open(Payslip slip) => Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => PayslipScreen(payslipId: slip.id, summary: slip),
      ),
    );
    return [
      Container(
        decoration: BoxDecoration(color: Palette.band, borderRadius: BorderRadius.circular(18)),
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              '${f.month(latest.periodStart)} · ${s.paidOn(f.dayMonth(latest.paymentDate))}',
              style: type.small(color: Palette.onBandMuted),
            ),
            const SizedBox(height: 8),
            Text(
              f.money(latest.net.amount, latest.net.currency),
              style: type.display(color: Palette.onBand),
              textDirection: TextDirection.ltr,
            ),
            const SizedBox(height: 2),
            Text(s.netPay, style: type.small(color: Palette.onBandMuted)),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: () => open(latest),
              style: FilledButton.styleFrom(
                // White on the burgundy band in both themes (owner test, 9 Dec 2026: the dark card
                // colour with burgundy words could not be read).
                backgroundColor: Palette.onBand,
                foregroundColor: Palette.band,
                minimumSize: const Size.fromHeight(48),
                textStyle: type.strong(color: Palette.band),
              ),
              child: Text(s.seeDetails),
            ),
          ],
        ),
      ),
      if (slips.length > 1) ...[
        SectionTitle(s.earlier),
        CardBox(
          padding: EdgeInsets.zero,
          child: Column(
            children: [
              for (final (i, slip) in slips.skip(1).indexed) ...[
                if (i > 0) Divider(height: 1, color: Palette.hairline),
                ListTile(
                  onTap: () => open(slip),
                  title: Text(f.month(slip.periodStart), style: type.body()),
                  trailing: Text(
                    f.money(slip.net.amount, slip.net.currency),
                    style: type.strong(),
                    textDirection: TextDirection.ltr,
                  ),
                ),
              ],
            ],
          ),
        ),
      ],
      const LoansSection(),
      Note(s.payPrivacy, icon: Icons.lock_outline),
    ];
  }
}
