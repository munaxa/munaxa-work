import 'dart:typed_data';

import 'package:flutter/services.dart' show rootBundle;
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

import '../api/models.dart';

/// The payslip as a formal PDF (owner, 8 Dec 2026): the company logo and name, the employee's
/// details, then income, deductions (as minus) and the net salary transferred to the bank.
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
    'loan' => _t('Loan instalment', 'قسط قرض'),
    'salary-advance' => _t('Salary advance instalment', 'قسط سلفة على الراتب'),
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

Future<Uint8List> buildPayslipPdf(
  PayslipDocument document, {
  required String language,
  Uint8List? logo,
}) async {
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
          _details(document, words),
          pw.SizedBox(height: 16),
          _lines(
            document,
            words,
            language,
            title: words.income,
            lines: document.payslip.earnings,
            minus: false,
            totalLabel: words.totalIncome,
            total: document.payslip.gross.amount,
          ),
          pw.SizedBox(height: 12),
          _lines(
            document,
            words,
            language,
            title: words.deductions,
            lines: document.payslip.deductionLines,
            minus: true,
            totalLabel: words.totalDeductions,
            total: document.payslip.deductions.amount,
          ),
          pw.SizedBox(height: 16),
          _net(document, words),
          pw.Spacer(),
          pw.Text(words.footer, style: const pw.TextStyle(fontSize: 8, color: PdfColors.grey600)),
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
  decoration: const pw.BoxDecoration(
    border: pw.Border(bottom: pw.BorderSide(width: 2, color: PdfColors.grey800)),
  ),
  child: pw.Row(
    crossAxisAlignment: pw.CrossAxisAlignment.start,
    mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
    children: [
      pw.Column(
        crossAxisAlignment: pw.CrossAxisAlignment.start,
        children: [
          if (logo != null && logo.isNotEmpty)
            pw.Container(height: 44, width: 160, child: pw.Image(pw.MemoryImage(logo), fit: pw.BoxFit.contain, alignment: pw.Alignment.centerLeft)),
          pw.SizedBox(height: 4),
          pw.Text(document.companyName ?? '', style: const pw.TextStyle(fontSize: 13, fontWeight: pw.FontWeight.bold)),
        ],
      ),
      pw.Column(
        crossAxisAlignment: pw.CrossAxisAlignment.end,
        children: [
          pw.Text(words.title, style: const pw.TextStyle(fontSize: 18, fontWeight: pw.FontWeight.bold)),
          _leadAndDate(words.monthLead, document.periodCode, 10),
        ],
      ),
    ],
  ),
);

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
      border: pw.Border(bottom: pw.BorderSide(width: 0.5, color: PdfColors.grey400)),
    ),
    child: pw.Row(
      mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
      children: [
        pw.Text(entry.$1, style: const pw.TextStyle(fontSize: 10, color: PdfColors.grey700)),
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

pw.Widget _lines(
  PayslipDocument document,
  _Words words,
  String language, {
  required String title,
  required List<PayslipLine> lines,
  required bool minus,
  required String totalLabel,
  required String total,
}) {
  String signed(String amount) => minus ? '-$amount' : amount;
  pw.Widget amount(String text, {bool strong = false, bool figure = true}) => pw.Padding(
    padding: const pw.EdgeInsets.symmetric(horizontal: 8, vertical: 5),
    child: pw.Text(
      text,
      textAlign: words.arabic ? pw.TextAlign.left : pw.TextAlign.right,
      textDirection: figure ? pw.TextDirection.ltr : null,
      style: pw.TextStyle(fontSize: 10, fontWeight: strong ? pw.FontWeight.bold : null),
    ),
  );
  pw.Widget label(String text, {bool strong = false}) => pw.Padding(
    padding: const pw.EdgeInsets.symmetric(horizontal: 8, vertical: 5),
    child: pw.Text(text, style: pw.TextStyle(fontSize: 10, fontWeight: strong ? pw.FontWeight.bold : null)),
  );
  return pw.Table(
    border: pw.TableBorder.all(width: 0.5, color: PdfColors.grey500),
    columnWidths: const {0: pw.FlexColumnWidth(3), 1: pw.FlexColumnWidth(1.3)},
    children: [
      pw.TableRow(
        decoration: const pw.BoxDecoration(color: PdfColors.grey200),
        children: [
          label(title, strong: true),
          amount(words.amount(document.payslip.net.currency), strong: true, figure: false),
        ],
      ),
      for (final line in lines)
        pw.TableRow(
          children: [
            label(payslipLineLabel(document, line.code, language)),
            amount(signed(line.amount.amount)),
          ],
        ),
      pw.TableRow(children: [label(totalLabel, strong: true), amount(signed(total), strong: true)]),
    ],
  );
}

pw.Widget _net(PayslipDocument document, _Words words) => pw.Container(
  padding: const pw.EdgeInsets.symmetric(horizontal: 12, vertical: 10),
  decoration: pw.BoxDecoration(border: pw.Border.all(width: 1.5, color: PdfColors.grey800)),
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
        style: const pw.TextStyle(fontSize: 15, fontWeight: pw.FontWeight.bold),
      ),
    ],
  ),
);
