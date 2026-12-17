import 'dart:typed_data';

import 'package:flutter/services.dart' show rootBundle;
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

import '../api/models.dart';

/// The payslip as a formal PDF (owner, 8 Dec 2026), in look "B: formal with totals on top" (owner,
/// 13 Dec 2026): the company logo and name, a strip with total income, total deductions and net
/// salary, the employee's details, one ledger of income then deductions (as minus, social security,
/// income tax and the provident fund first), and the net salary transferred to the bank.
///
/// Each line is one plain label and its amount, with no calculation text. A detail the API could
/// not give is left out rather than guessed. The amounts are the exact decimals the API computed.
/// One bundled font (IBM Plex Sans Arabic, which carries Latin letters too) writes both languages.
/// "Munaxa" is never translated (owner rule, 1 December 2026).

class _Words {
  const _Words(this.arabic);

  final bool arabic;

  String _t(String english, String arabic) => this.arabic ? arabic : english;

  String get title => _t('Payslip', 'قسيمة راتب');
  String get monthLead => _t('Salary for', 'راتب شهر');
  String get employeeCode => _t('Employee code', 'رقم الموظف');
  String get employeeName => _t('Employee name', 'اسم الموظف');
  String get department => _t('Department', 'القسم');
  String get position => _t('Position', 'المسمى الوظيفي');
  String get site => _t('Work site', 'موقع العمل');
  String get remote => _t('Remote', 'عن بُعد');
  String get hireDate => _t('Hiring date', 'تاريخ التعيين');
  String get salaryMonth => _t('Salary month', 'شهر الراتب');
  String get attendedDays => _t('Days attended', 'أيام الحضور');
  String get income => _t('Income', 'الدخل');
  String get deductions => _t('Deductions', 'الاقتطاعات');
  String amount(String currency) => _t('Amount ($currency)', 'المبلغ ($currency)');
  String get totalIncome => _t('Total income', 'إجمالي الدخل');
  String get totalDeductions => _t('Total deductions', 'إجمالي الاقتطاعات');
  String get net => _t('Net salary', 'صافي الراتب');
  String get depositedLead => _t('Transferred to your bank account on', 'حُوّل إلى حسابك البنكي بتاريخ');
  String get footer => _t('Produced by Munaxa Work.', 'صادرة عن Munaxa Work.');

  /// Our own words for the codes the Jordan pack and payroll write.
  String? code(String code) => switch (code) {
    'salary' => _t('Basic salary', 'الراتب الأساسي'),
    'jo-ssc-employee' => _t('Social security deduction', 'اقتطاع الضمان الاجتماعي'),
    'jo-income-tax' => _t('Income tax', 'ضريبة الدخل'),
    'jo-eos-income-tax' => _t('Income tax on end of service pay', 'ضريبة الدخل على مكافأة نهاية الخدمة'),
    'jo-national-contribution' => _t('National contribution', 'المساهمة الوطنية'),
    'jo-overtime-125' => _t('Overtime (working day)', 'عمل إضافي (يوم عمل)'),
    'jo-overtime-150' => _t('Overtime (rest day or holiday)', 'عمل إضافي (عطلة أسبوعية أو رسمية)'),
    'jo-leave-payout' => _t('Unused leave paid', 'بدل إجازات غير مستخدمة'),
    'jo-end-of-service' => _t('End of service pay', 'مكافأة نهاية الخدمة'),
    'loan' => _t('Other deductions (Loan)', 'اقتطاعات أخرى (قرض)'),
    'salary-advance' => _t('Other deductions (Salary advance)', 'اقتطاعات أخرى (سلفة على الراتب)'),
    'provident-fund' => _t('Provident fund', 'صندوق الادخار'),
    _ => null,
  };
}

/// Our plain words for a pay code the Jordan pack or payroll writes, or null for one we do not know.
/// The payslip screen uses the same words as the PDF (owner, 8 Dec 2026).
String? knownPayCode(String code, String language) => _Words(language == 'ar').code(code);

/// A line's label: our words for a code we know, the company's own name for its code, else the code.
String payslipLineLabel(PayslipDocument document, String code, String language) =>
    _Words(language == 'ar').code(code) ?? document.lineNames[code] ?? code;

/// The file name a saved payslip gets: `payslip-2026-06.pdf`.
String payslipFileName(PayslipDocument document) =>
    'payslip-${document.periodCode.isEmpty ? document.payslip.periodStart : document.periodCode}.pdf';

/// The order deductions are shown in (owner, 13 Dec 2026): social security, income tax, national
/// contribution and the provident fund first, then every other deduction in the order payroll wrote it.
List<PayslipLine> payslipDeductionOrder(List<PayslipLine> lines) {
  const first = ['jo-ssc-employee', 'jo-income-tax', 'jo-eos-income-tax', 'jo-national-contribution', 'provident-fund'];
  int rank(String code) => first.contains(code) ? first.indexOf(code) : first.length;
  final indexed = [for (var index = 0; index < lines.length; index++) (index, lines[index])];
  indexed.sort((a, b) {
    final byRank = rank(a.$2.code).compareTo(rank(b.$2.code));
    return byRank != 0 ? byRank : a.$1.compareTo(b.$1);
  });
  return [for (final entry in indexed) entry.$2];
}

final _maroon = PdfColor.fromHex('#5b1a2b');
final _tint = PdfColor.fromHex('#f6f1f2');
final _red = PdfColor.fromHex('#9b2c2c');

Future<Uint8List> buildPayslipPdf(PayslipDocument document, {required String language, Uint8List? logo}) async {
  final regular = pw.Font.ttf(await rootBundle.load('assets/fonts/ibm_plex_sans_arabic_regular.ttf'));
  final bold = pw.Font.ttf(await rootBundle.load('assets/fonts/ibm_plex_sans_arabic_bold.ttf'));
  final words = _Words(language == 'ar');
  final pdf = pw.Document(
    title: words.title,
    author: document.companyName ?? '',
    creator: 'Munaxa Work',
    theme: pw.ThemeData.withFont(base: regular, bold: bold),
  );
  pdf.addPage(
    pw.Page(
      pageFormat: PdfPageFormat.a4,
      margin: const pw.EdgeInsets.all(36),
      textDirection: words.arabic ? pw.TextDirection.rtl : pw.TextDirection.ltr,
      build: (context) => pw.Column(
        crossAxisAlignment: pw.CrossAxisAlignment.stretch,
        children: [
          _head(document, words, logo),
          pw.SizedBox(height: 14),
          _summary(document, words),
          pw.SizedBox(height: 14),
          _details(document, words),
          pw.SizedBox(height: 14),
          _ledger(document, words, language),
          pw.SizedBox(height: 14),
          _net(document, words),
          pw.Spacer(),
          _footer(document, words),
        ],
      ),
    ),
  );
  return pdf.save();
}

/// A sentence ending in a date, the date set apart and left to right, so an Arabic line never
/// shows `2026-07-01` backwards.
pw.Widget _leadAndDate(String lead, String date, double size) {
  final style = pw.TextStyle(fontSize: size, color: PdfColors.grey700);
  return pw.Row(
    mainAxisSize: pw.MainAxisSize.min,
    children: [
      pw.Text(lead, style: style),
      pw.SizedBox(width: 3),
      pw.Text(date, style: style, textDirection: pw.TextDirection.ltr),
    ],
  );
}

pw.Widget _head(PayslipDocument document, _Words words, Uint8List? logo) => pw.Container(
  padding: const pw.EdgeInsets.only(bottom: 10),
  decoration: pw.BoxDecoration(
    border: pw.Border(bottom: pw.BorderSide(width: 3, color: _maroon)),
  ),
  child: pw.Row(
    crossAxisAlignment: pw.CrossAxisAlignment.end,
    mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
    children: [
      pw.Column(
        crossAxisAlignment: pw.CrossAxisAlignment.start,
        children: [
          if (logo != null && logo.isNotEmpty)
            pw.Container(
              height: 44,
              width: 160,
              child: pw.Image(pw.MemoryImage(logo), fit: pw.BoxFit.contain, alignment: pw.Alignment.centerLeft),
            ),
          pw.SizedBox(height: 4),
          pw.Text(
            document.companyName ?? '',
            style: pw.TextStyle(fontSize: 14, fontWeight: pw.FontWeight.bold, color: _maroon),
          ),
        ],
      ),
      pw.Column(
        crossAxisAlignment: pw.CrossAxisAlignment.end,
        children: [
          pw.Text(words.title, style: const pw.TextStyle(fontSize: 20, fontWeight: pw.FontWeight.bold)),
          _leadAndDate(words.monthLead, document.periodCode, 10),
        ],
      ),
    ],
  ),
);

/// Total income, total deductions and net salary at a glance; the net box filled in the company colour.
pw.Widget _summary(PayslipDocument document, _Words words) {
  final payslip = document.payslip;
  final currency = payslip.net.currency;
  pw.Widget box(String label, String amount, {bool strong = false}) => pw.Expanded(
    child: pw.Container(
      padding: const pw.EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      decoration: pw.BoxDecoration(
        color: strong ? _maroon : null,
        border: pw.Border.all(width: 0.8, color: strong ? _maroon : PdfColors.grey400),
        borderRadius: const pw.BorderRadius.all(pw.Radius.circular(4)),
      ),
      child: pw.Column(
        crossAxisAlignment: pw.CrossAxisAlignment.start,
        children: [
          pw.Text(label, style: pw.TextStyle(fontSize: 8.5, color: strong ? PdfColors.grey200 : PdfColors.grey700)),
          pw.SizedBox(height: 3),
          pw.Text(
            '$amount $currency',
            textDirection: pw.TextDirection.ltr,
            style: pw.TextStyle(fontSize: 13, fontWeight: pw.FontWeight.bold, color: strong ? PdfColors.white : null),
          ),
        ],
      ),
    ),
  );
  return pw.Row(
    children: [
      box(words.totalIncome, payslip.gross.amount),
      pw.SizedBox(width: 8),
      box(words.totalDeductions, '-${payslip.deductions.amount}'),
      pw.SizedBox(width: 8),
      box(words.net, payslip.net.amount, strong: true),
    ],
  );
}

pw.Widget _details(PayslipDocument document, _Words words) {
  final entries = <(String, String?)>[
    (words.employeeCode, document.employmentNumber),
    (words.employeeName, document.employeeName),
    (words.department, document.department),
    (words.position, document.position),
    (words.site, document.remote ? words.remote : document.workSite),
    (words.hireDate, document.hireDate),
    (words.salaryMonth, document.periodCode),
    (words.attendedDays, document.attendedDays?.toString()),
  ].where((entry) => entry.$2 != null && entry.$2!.isNotEmpty).toList();
  pw.Widget cell((String, String?) entry) => pw.Container(
    padding: const pw.EdgeInsets.symmetric(vertical: 4),
    decoration: const pw.BoxDecoration(
      border: pw.Border(bottom: pw.BorderSide(width: 0.5, color: PdfColors.grey300)),
    ),
    child: pw.Row(
      mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
      children: [
        pw.Text(entry.$1, style: const pw.TextStyle(fontSize: 10, color: PdfColors.grey600)),
        pw.Text(entry.$2!, style: const pw.TextStyle(fontSize: 10, fontWeight: pw.FontWeight.bold)),
      ],
    ),
  );
  final rows = <pw.Widget>[];
  for (var index = 0; index < entries.length; index += 2) {
    rows.add(
      pw.Row(
        children: [
          pw.Expanded(child: cell(entries[index])),
          pw.SizedBox(width: 24),
          pw.Expanded(child: index + 1 < entries.length ? cell(entries[index + 1]) : pw.SizedBox()),
        ],
      ),
    );
  }
  return pw.Column(children: rows);
}

/// One ledger: an income heading, its lines and total, then a deductions heading, its lines and total.
/// Rows, not a table, so the label sits at the start and the amount at the end in Arabic too.
pw.Widget _ledger(PayslipDocument document, _Words words, String language) {
  final payslip = document.payslip;
  pw.TextStyle style({bool strong = false, PdfColor? color}) =>
      pw.TextStyle(fontSize: 10, fontWeight: strong ? pw.FontWeight.bold : null, color: color);
  // A figure is right-aligned in a fixed box, so decimal points line up in both languages.
  pw.Widget figure(String text, pw.TextStyle style) => pw.SizedBox(
    width: 90,
    child: pw.Text(text, textAlign: pw.TextAlign.right, textDirection: pw.TextDirection.ltr, style: style),
  );
  pw.Widget row(pw.BoxDecoration decoration, String label, pw.Widget end, {bool strong = false, PdfColor? color}) =>
      pw.Container(
        decoration: decoration,
        padding: const pw.EdgeInsets.symmetric(horizontal: 8, vertical: 5),
        child: pw.Row(
          children: [
            pw.Expanded(
              child: pw.Text(
                label,
                style: style(strong: strong, color: color),
              ),
            ),
            end,
          ],
        ),
      );
  const line = pw.BoxDecoration(
    border: pw.Border(bottom: pw.BorderSide(width: 0.5, color: PdfColors.grey300)),
  );
  const total = pw.BoxDecoration(
    border: pw.Border(top: pw.BorderSide(width: 1.5, color: PdfColors.grey800)),
  );
  List<pw.Widget> section(String title, List<PayslipLine> lines, bool minus, String totalLabel, String sum) {
    String signed(String value) => minus ? '-$value' : value;
    final tone = minus ? _red : null;
    return [
      row(
        pw.BoxDecoration(color: _tint),
        title,
        pw.Text(words.amount(payslip.net.currency), style: style(strong: true, color: _maroon)),
        strong: true,
        color: _maroon,
      ),
      for (final entry in lines)
        row(
          line,
          payslipLineLabel(document, entry.code, language),
          figure(signed(entry.amount.amount), style(color: tone)),
        ),
      row(total, totalLabel, figure(signed(sum), style(strong: true, color: tone)), strong: true),
    ];
  }

  return pw.Column(
    crossAxisAlignment: pw.CrossAxisAlignment.stretch,
    children: [
      ...section(words.income, payslip.earnings, false, words.totalIncome, payslip.gross.amount),
      pw.SizedBox(height: 6),
      ...section(
        words.deductions,
        payslipDeductionOrder(payslip.deductionLines),
        true,
        words.totalDeductions,
        payslip.deductions.amount,
      ),
    ],
  );
}

pw.Widget _net(PayslipDocument document, _Words words) => pw.Container(
  padding: const pw.EdgeInsets.symmetric(horizontal: 12, vertical: 10),
  decoration: pw.BoxDecoration(
    border: pw.Border.all(width: 1.5, color: _maroon),
    borderRadius: const pw.BorderRadius.all(pw.Radius.circular(4)),
  ),
  child: pw.Row(
    mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
    children: [
      pw.Column(
        crossAxisAlignment: pw.CrossAxisAlignment.start,
        children: [
          pw.Text(words.net, style: const pw.TextStyle(fontSize: 12, fontWeight: pw.FontWeight.bold)),
          _leadAndDate(words.depositedLead, document.payslip.paymentDate, 9),
        ],
      ),
      pw.Text(
        '${document.payslip.net.amount} ${document.payslip.net.currency}',
        textDirection: pw.TextDirection.ltr,
        style: pw.TextStyle(fontSize: 17, fontWeight: pw.FontWeight.bold, color: _maroon),
      ),
    ],
  ),
);

pw.Widget _footer(PayslipDocument document, _Words words) {
  const style = pw.TextStyle(fontSize: 8, color: PdfColors.grey600);
  final reference = [
    document.employmentNumber,
    document.periodCode,
  ].where((part) => part != null && part.isNotEmpty).join(' · ');
  return pw.Container(
    padding: const pw.EdgeInsets.only(top: 4),
    decoration: const pw.BoxDecoration(
      border: pw.Border(top: pw.BorderSide(width: 0.5, color: PdfColors.grey300)),
    ),
    child: pw.Row(
      mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
      children: [
        pw.Text(words.footer, style: style),
        pw.Text(reference, style: style, textDirection: pw.TextDirection.ltr),
      ],
    ),
  );
}
