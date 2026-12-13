import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:munaxa_work/src/api/models.dart';
import 'package:munaxa_work/src/payroll/payslip_pdf.dart';

/// The payslip PDF (owner, 8 Dec 2026): the document the API gives, read; plain one-line labels,
/// deductions named as the owner asked; a real PDF in both languages.
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  final json = {
    'payslip': {
      'payrollResultId': 'r1',
      'periodCode': '2026-06',
      'periodStart': '2026-06-01',
      'periodEnd': '2026-06-30',
      'paymentDate': '2026-07-01',
      'gross': {'amount': '820.000', 'currencyCode': 'JOD'},
      'totalDeductions': {'amount': '65.000', 'currencyCode': 'JOD'},
      'net': {'amount': '755.000', 'currencyCode': 'JOD'},
      'earnings': [
        {
          'lineId': 'e1',
          'code': 'salary',
          'amount': {'amount': '700.000', 'currencyCode': 'JOD'},
        },
        {
          'lineId': 'e2',
          'code': 'housing',
          'amount': {'amount': '120.000', 'currencyCode': 'JOD'},
        },
      ],
      'deductions': [
        {
          'lineId': 'd1',
          'code': 'jo-ssc-employee',
          'amount': {'amount': '61.500', 'currencyCode': 'JOD'},
        },
        {
          'lineId': 'd2',
          'code': 'jo-income-tax',
          'amount': {'amount': '3.500', 'currencyCode': 'JOD'},
        },
      ],
    },
    'header': {
      'companyName': {'en': 'Munaxa Group', 'ar': 'مجموعة Munaxa'},
      'employmentNumber': 'EMP-2021-000004',
      'employeeName': {'en': 'Sara Haddad', 'ar': 'سارة حداد'},
      'hireDate': '2021-03-01',
      'attendedDays': 21,
      'remote': true,
    },
    'lineNames': {
      'housing': {'en': 'Housing allowance', 'ar': 'بدل السكن'},
    },
    'hasLogo': false,
  };

  test('reads the document the API gives', () {
    final document = PayslipDocument.from(jsonDecode(jsonEncode(json)), 'en');
    expect(document.employmentNumber, 'EMP-2021-000004');
    expect(document.employeeName, 'Sara Haddad');
    expect(document.attendedDays, 21);
    expect(document.remote, isTrue);
    expect(document.payslip.net.amount, '755.000');
    expect(payslipFileName(document), 'payslip-2026-06.pdf');
  });

  test('labels each line in one plain line', () {
    final english = PayslipDocument.from(json, 'en');
    expect(payslipLineLabel(english, 'jo-ssc-employee', 'en'), 'Social security deduction');
    expect(payslipLineLabel(english, 'jo-income-tax', 'en'), 'Income tax');
    expect(payslipLineLabel(english, 'housing', 'en'), 'Housing allowance');
    final arabic = PayslipDocument.from(json, 'ar');
    expect(payslipLineLabel(arabic, 'housing', 'ar'), 'بدل السكن');
    expect(payslipLineLabel(arabic, 'jo-income-tax', 'ar'), 'ضريبة الدخل');
  });

  test('shows social security, income tax and the provident fund before other deductions', () {
    final document = PayslipDocument.from(json, 'en');
    final money = document.payslip.net;
    final lines = [
      for (final code in ['other', 'provident-fund', 'loan', 'jo-income-tax', 'jo-ssc-employee'])
        PayslipLine(code: code, amount: money),
    ];
    expect(payslipDeductionOrder(lines).map((line) => line.code), [
      'jo-ssc-employee',
      'jo-income-tax',
      'provident-fund',
      'other',
      'loan',
    ]);
  });

  for (final language in ['en', 'ar']) {
    test('builds a PDF in $language', () async {
      final bytes = await buildPayslipPdf(PayslipDocument.from(json, language), language: language);
      expect(ascii.decode(bytes.sublist(0, 5)), '%PDF-');
    });
  }
}
