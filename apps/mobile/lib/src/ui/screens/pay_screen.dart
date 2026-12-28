import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../api/work_api.dart';
import '../../app/app_state.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';
import '../widgets/time_card.dart';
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
        // My latest pay on the burgundy top (owner, 16 Dec 2026).
        hero: result is ApiOk<List<Payslip>> && result.value.isNotEmpty
            ? _latest(context, app, result.value.first)
            : null,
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

  void _open(BuildContext context, Payslip slip) => Navigator.of(context).push(
    MaterialPageRoute<void>(
      builder: (_) => PayslipScreen(payslipId: slip.id, summary: slip),
    ),
  );

  Widget _latest(BuildContext context, AppState app, Payslip latest) {
    final s = app.s;
    final f = app.formats;
    final type = app.type;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          '${f.month(latest.periodStart)} · ${s.paidOn(f.dayMonth(latest.paymentDate))}',
          style: type.small(color: Palette.onBandMuted, weight: FontWeight.w600),
        ),
        const SizedBox(height: 6),
        FittedBox(
          fit: BoxFit.scaleDown,
          alignment: AlignmentDirectional.centerStart,
          child: Text(
            f.money(latest.net.amount, latest.net.currency),
            style: type
                .figure(color: Palette.onBand, size: 48)
                .copyWith(height: 1.05, letterSpacing: -1.5, fontFeatures: const [FontFeature.tabularFigures()]),
            textDirection: TextDirection.ltr,
          ),
        ),
        const SizedBox(height: 2),
        Text(s.netPay, style: type.small(color: Palette.onBandMuted)),
        const SizedBox(height: 18),
        HeroButton(label: s.seeDetails, icon: Icons.receipt_long_rounded, onPressed: () => _open(context, latest)),
      ],
    );
  }

  List<Widget> _list(BuildContext context, AppState app, List<Payslip> slips) {
    final s = app.s;
    final f = app.formats;
    final type = app.type;
    void open(Payslip slip) => _open(context, slip);
    return [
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
