import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:printing/printing.dart';

import '../../api/models.dart';
import '../../api/work_api.dart';
import '../../app/app_state.dart';
import '../../payroll/payslip_pdf.dart';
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
  bool _preparing = false;

  /// The formal payslip as a PDF (owner, 8 Dec 2026), handed to the phone's print and save sheet,
  /// where "Save as PDF" downloads it. Built on the phone from the API's answer; the app itself
  /// keeps no copy.
  Future<void> _downloadPdf(AppState app) async {
    if (_preparing) return;
    setState(() => _preparing = true);
    try {
      final id = Uri.encodeComponent(widget.payslipId);
      final result = await app.api.get(
        '/me/payroll/payslips/$id/document',
        (json) => PayslipDocument.from(json, app.language),
      );
      if (!mounted) return;
      if (result is! ApiOk<PayslipDocument>) {
        showToast(context, problemText(app, result));
        return;
      }
      final document = result.value;
      Uint8List? logo;
      if (document.hasLogo) {
        final answer = await app.api.bytes('/me/payroll/company-logo');
        if (answer is ApiOk<Uint8List>) logo = answer.value;
      }
      final bytes = await buildPayslipPdf(document, language: app.language, logo: logo);
      await Printing.layoutPdf(name: payslipFileName(document), onLayout: (_) async => bytes);
    } finally {
      if (mounted) setState(() => _preparing = false);
    }
  }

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
        actions: [
          IconButton(
            tooltip: _preparing ? app.s.preparingPdf : app.s.downloadPdf,
            onPressed: _preparing ? null : () => _downloadPdf(app),
            icon: _preparing
                ? const SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.picture_as_pdf_outlined),
          ),
        ],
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
      _Section(title: s.takenOff, lines: slip.deductionLines, total: slip.deductions, minus: true),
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
  const _Section({required this.title, required this.lines, required this.total, this.minus = false});

  final String title;

  /// Taken off: amounts shown with a minus.
  final bool minus;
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
                  child: SideBySide(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    gap: 12,
                    // One plain line per item, no calculation text (owner, 8 Dec 2026): "Social
                    // security deduction", "Income tax". What is taken off shows as a minus.
                    main: Text(payLineName(app.language, line.code), style: type.body()),
                    trailing: Text(
                      '${minus ? '-' : ''}${f.money(line.amount.amount, '').trim()}',
                      style: type.body(),
                      textDirection: TextDirection.ltr,
                    ),
                  ),
                ),
              const Divider(height: 8, color: Palette.hairline),
              SideBySide(
                gap: 12,
                main: Text(app.s.total, style: type.strong()),
                trailing: Text(
                  minus
                      ? '-${f.money(total.amount, total.currency)}'
                      : f.money(total.amount, total.currency),
                  style: type.strong(),
                  textDirection: TextDirection.ltr,
                ),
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
  final pack = knownPayCode(code, language);
  if (pack != null) return pack;
  const known = {
    'BASIC': ('Basic salary', 'الراتب الأساسي'),
    'BASIC_SALARY': ('Basic salary', 'الراتب الأساسي'),
    'TRANSPORT': ('Transport allowance', 'بدل المواصلات'),
    'TRANSPORT_ALLOWANCE': ('Transport allowance', 'بدل المواصلات'),
    'HOUSING': ('Housing allowance', 'بدل السكن'),
    'HOUSING_ALLOWANCE': ('Housing allowance', 'بدل السكن'),
    'OVERTIME': ('Overtime', 'العمل الإضافي'),
    'SSC_EMPLOYEE': ('Social security deduction', 'اقتطاع الضمان الاجتماعي'),
    'SOCIAL_SECURITY': ('Social security deduction', 'اقتطاع الضمان الاجتماعي'),
    'INCOME_TAX': ('Income tax', 'ضريبة الدخل'),
  };
  final hit = known[code.toUpperCase()];
  if (hit != null) return language == 'ar' ? hit.$2 : hit.$1;
  final words = code.replaceAll(RegExp(r'[_\-.]+'), ' ').trim().toLowerCase();
  return words.isEmpty ? code : words[0].toUpperCase() + words.substring(1);
}
