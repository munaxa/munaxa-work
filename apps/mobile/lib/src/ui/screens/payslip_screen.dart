import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../api/work_api.dart';
import '../../app/app_state.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';

/// One payslip: what was earned, what was taken off, and the net. Amounts exactly as computed.
class PayslipScreen extends StatefulWidget {
  const PayslipScreen({super.key, required this.payslipId, required this.summary});

  final String payslipId;
  final Payslip summary;

  @override
  State<PayslipScreen> createState() => _PayslipScreenState();
}

class _PayslipScreenState extends State<PayslipScreen> {
  @override
  void initState() {
    super.initState();
    SecureScreen.set(true);
  }

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final f = app.formats;
    return Scaffold(
      appBar: AppBar(
        backgroundColor: Palette.page,
        surfaceTintColor: Palette.page,
        title: Text(f.month(widget.summary.periodStart), style: app.type.heading()),
      ),
      body: Loader<Payslip>(
        load: () => app.api.get(
          '/me/payroll/payslips/${Uri.encodeComponent(widget.payslipId)}',
          (json) => Payslip.from(json, app.language),
        ),
        builder: (context, result, reload) => RefreshIndicator(
          color: Palette.brand,
          onRefresh: reload,
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
            children: switch (result) {
              null => [const Skeleton()],
              ApiOk(:final value) => _detail(app, value),
              _ => [StatusPanel(message: problemText(app, result), onRetry: reload)],
            },
          ),
        ),
      ),
    );
  }

  List<Widget> _detail(AppState app, Payslip slip) {
    final s = app.s;
    final f = app.formats;
    final type = app.type;
    return [
      Container(
        decoration: BoxDecoration(color: Palette.band, borderRadius: BorderRadius.circular(18)),
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              '${s.netPayShort} · ${s.paidOn(f.dayMonth(slip.paymentDate))}',
              style: type.small(color: Palette.onBandMuted),
            ),
            const SizedBox(height: 8),
            Text(
              f.money(slip.net.amount, slip.net.currency),
              style: type.display(color: Palette.onBand),
              textDirection: TextDirection.ltr,
            ),
          ],
        ),
      ),
      _Section(title: s.youEarned, lines: slip.earnings, total: slip.gross),
      _Section(title: s.takenOff, lines: slip.deductionLines, total: slip.deductions),
      Note(s.payslipHelp),
    ];
  }

  @override
  void dispose() {
    // Back on the Pay tab, which keeps the screen secure itself.
    super.dispose();
  }
}

class _Section extends StatelessWidget {
  const _Section({required this.title, required this.lines, required this.total});

  final String title;
  final List<PayslipLine> lines;
  final Money total;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final type = app.type;
    final f = app.formats;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionTitle(title),
        CardBox(
          child: Column(
            children: [
              for (final line in lines)
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(payLineName(app.language, line.code), style: type.body()),
                            if (line.explanation != null) Text(line.explanation!, style: type.tiny()),
                          ],
                        ),
                      ),
                      Text(
                        f.money(line.amount.amount, '').trim(),
                        style: type.body(),
                        textDirection: TextDirection.ltr,
                      ),
                    ],
                  ),
                ),
              const Divider(height: 8, color: Palette.hairline),
              Row(
                children: [
                  Expanded(child: Text(app.s.total, style: type.strong())),
                  Text(
                    f.money(total.amount, total.currency),
                    style: type.strong(),
                    textDirection: TextDirection.ltr,
                  ),
                ],
              ),
            ],
          ),
        ),
      ],
    );
  }
}

/// A pay line's code in words: known codes are named, others shown tidied ("BASIC_SALARY" →
/// "Basic salary").
String payLineName(String language, String code) {
  const known = {
    'BASIC': ('Basic salary', 'الراتب الأساسي'),
    'BASIC_SALARY': ('Basic salary', 'الراتب الأساسي'),
    'TRANSPORT': ('Transport allowance', 'بدل المواصلات'),
    'TRANSPORT_ALLOWANCE': ('Transport allowance', 'بدل المواصلات'),
    'HOUSING': ('Housing allowance', 'بدل السكن'),
    'HOUSING_ALLOWANCE': ('Housing allowance', 'بدل السكن'),
    'OVERTIME': ('Overtime', 'العمل الإضافي'),
    'SSC_EMPLOYEE': ('Social security', 'الضمان الاجتماعي'),
    'SOCIAL_SECURITY': ('Social security', 'الضمان الاجتماعي'),
    'INCOME_TAX': ('Income tax', 'ضريبة الدخل'),
  };
  final hit = known[code.toUpperCase()];
  if (hit != null) return language == 'ar' ? hit.$2 : hit.$1;
  final words = code.replaceAll(RegExp(r'[_\-.]+'), ' ').trim().toLowerCase();
  return words.isEmpty ? code : words[0].toUpperCase() + words.substring(1);
}
