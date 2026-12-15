import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:munaxa_work/src/api/models.dart';
import 'package:munaxa_work/src/l10n/formats.dart';
import 'package:munaxa_work/src/l10n/strings.dart';

void main() {
  setUpAll(() async {
    await initializeDateFormatting('en');
    await initializeDateFormatting('ar');
  });

  test('money keeps the exact decimal and groups thousands', () {
    const f = Formats('en');
    expect(f.money('1184.500', 'JOD'), 'JOD 1,184.500');
    expect(f.money('-82.5', 'JOD'), '-JOD 82.5');
    expect(f.money('1234567', 'USD'), 'USD 1,234,567');
  });

  test('loan amounts in minor units become the exact decimal', () {
    Money m(String minor, int exponent) =>
        moneyFromMinor({'amountMinor': minor, 'currencyCode': 'JOD', 'currencyExponent': exponent});
    expect(m('150000', 3).amount, '150.000');
    expect(m('5', 3).amount, '0.005');
    expect(m('-1250', 2).amount, '-12.50');
    expect(m('700', 0).amount, '700');
    expect(m('150000', 3).currency, 'JOD');
  });

  test('a loan reads its schedule in order, taken months first', () {
    Map<String, Object?> amount(String minor) => {'amountMinor': minor, 'currencyCode': 'JOD', 'currencyExponent': 3};
    final loan = OwnLoan.from({
      'loanId': 'l-1',
      'kind': 'loan',
      'state': 'active',
      'amount': amount('200000'),
      'instalmentCount': 2,
      'instalment': amount('100000'),
      'repaymentsKnown': true,
      'repaid': amount('100000'),
      'remaining': amount('100000'),
      'repayments': [
        {'period': '2026-11', 'amount': amount('100000')},
      ],
      'upcoming': [
        {'period': '2026-12', 'amount': amount('100000')},
      ],
    });
    expect(loan.remaining?.amount, '100.000');
    expect(loan.months.map((m) => '${m.period}:${m.taken}'), ['2026-11:true', '2026-12:false']);
    final unknown = OwnLoan.from({'loanId': 'l-2', 'repaymentsKnown': false, 'repaid': amount('1')});
    expect(unknown.repaid, isNull);
    expect(S.of('ar').loanKind('advance'), 'سلفة على الراتب');
  });

  test('durations and hours in both languages', () {
    expect(const Formats('en').duration(250), '4 h 10 min');
    expect(const Formats('en').duration(45), '45 min');
    expect(const Formats('ar').duration(120), '2 س');
    expect(const Formats('en').hours(6720), '112 hours');
    expect(const Formats('en').hours(450), '7.5 hours');
    expect(const Formats('en').hours(60), '1 hour');
  });

  test('leave in days of eight hours', () {
    expect(const Formats('en').days(6720), '14 days');
    expect(const Formats('en').days(480), '1 day');
    expect(const Formats('en').days(240), '0.5 days');
    expect(const Formats('ar').days(1440), '3 أيام');
    expect(const Formats('ar').days(960), 'يومان');
  });

  test('hourly leave reads in hours, day leave in days', () {
    expect(const Formats('en').leaveLength(150, hourly: true), '2 h 30 min');
    expect(const Formats('en').leaveLength(240, hourly: false), '0.5 days');
    final hourly = LeaveRequest.from({
      'leaveRequestId': 'r1',
      'totalMinutes': 120,
      'days': [
        {'onDate': '2026-12-06', 'portion': 'hours', 'startLocal': '09:00', 'endLocal': '11:00'},
      ],
    });
    expect(hourly.hourly, isTrue);
    expect(
      LeaveRequest.from({
        'days': [
          {'onDate': '2026-12-06', 'portion': 'full'},
        ],
      }).hourly,
      isFalse,
    );
  });

  test('ranges', () {
    expect(const Formats('en').range('2026-12-06', '2026-12-10'), '6 to 10 Dec');
    expect(const Formats('en').range('2026-12-06', '2026-12-06'), '6 Dec');
    expect(const Formats('en').range('2026-11-29', '2026-12-05'), '29 Nov to 5 Dec');
  });

  test('times keep Western digits in Arabic', () {
    expect(const Formats('ar').time(DateTime(2026, 12, 1, 7, 52)), '07:52');
  });

  test('"Munaxa" is never translated in Arabic', () {
    for (final text in [S.ar.appName, S.ar.lockedBody, S.ar.offline]) {
      expect(text, contains('Munaxa'));
      expect(text, isNot(contains('مناكسا')));
    }
  });

  test('a refusal key becomes a sentence a person understands', () {
    expect(S.en.refusal('leave.rejection.insufficient_balance'), contains('Not enough leave'));
    expect(S.en.refusal('attendance.conflict.no_own_employment'), S.en.notLinked);
    expect(S.en.refusal('something.unknown'), 'That was not accepted.');
  });

  test('models survive odd shapes', () {
    expect(MyAttendance.from(null).linked, isFalse);
    expect(LeaveRequest.list({'items': 'nope'}), isEmpty);
    expect(
      Payslip.from({
        'net': {'amount': '10.000', 'currencyCode': 'JOD'},
      }).net.amount,
      '10.000',
    );
    final attendance = MyAttendance.from({
      'linked': true,
      'today': '2026-12-01',
      'recentPunches': [
        {'kind': 'clock_in', 'occurredAt': '2026-12-01T05:00:00Z', 'attendanceDate': '2026-12-01'},
        {'kind': 'clock_out', 'occurredAt': '2026-12-01T07:00:00Z', 'attendanceDate': '2026-12-01'},
        {'kind': 'clock_in', 'occurredAt': '2026-12-01T08:00:00Z', 'attendanceDate': '2026-12-01'},
      ],
      'openSince': '2026-12-01T08:00:00Z',
      'openDate': '2026-12-01',
    });
    expect(attendance.inSince, DateTime.parse('2026-12-01T08:00:00Z').toLocal());
    // Only a start with its stop counts (owner, 15 Dec 2026): the open stretch adds nothing yet.
    expect(attendance.workedTodayMinutes, 120);
    expect(attendance.lastPunchNow?.kind, 'clock_in');
  });

  group('a clock-in forgotten yesterday (owner test, 15 Dec 2026)', () {
    // Monday 09:41 in, never out; Tuesday the app opens at 17:00 Amman.
    const monday = {'kind': 'clock_in', 'occurredAt': '2026-12-14T06:41:54Z', 'attendanceDate': '2026-12-14'};

    test('is not open today: the next punch is a clock-in, and nothing is counted', () {
      final attendance = MyAttendance.from({
        'linked': true,
        'today': '2026-12-15',
        'recentPunches': [monday],
      });
      expect(attendance.inSince, isNull);
      expect(attendance.inSinceDate, isNull);
      expect(attendance.lastPunchNow, isNull);
      expect(attendance.workedTodayMinutes, 0);
    });

    test('after today’s clock-in, only today’s punch is open, with no hours yet', () {
      final attendance = MyAttendance.from({
        'linked': true,
        'today': '2026-12-15',
        'recentPunches': [
          monday,
          {'kind': 'clock_in', 'occurredAt': '2026-12-15T14:00:52Z', 'attendanceDate': '2026-12-15'},
        ],
        'openSince': '2026-12-15T14:00:52Z',
        'openDate': '2026-12-15',
      });
      expect(attendance.inSince, DateTime.parse('2026-12-15T14:00:52Z').toLocal());
      expect(attendance.inSinceDate, '2026-12-15');
      expect(attendance.workedTodayMinutes, 0);
    });

    test('an older server that sends no openSince is read from today’s punches only', () {
      final attendance = MyAttendance.from({
        'linked': true,
        'today': '2026-12-15',
        'recentPunches': [monday],
      });
      expect(attendance.inSince, isNull);
    });
  });

  test('a shift through midnight stays open the morning after', () {
    final attendance = MyAttendance.from({
      'linked': true,
      'today': '2026-12-15',
      'recentPunches': [
        {'kind': 'clock_in', 'occurredAt': '2026-12-14T19:00:00Z', 'attendanceDate': '2026-12-14'},
        {'kind': 'break_start', 'occurredAt': '2026-12-15T00:30:00Z', 'attendanceDate': '2026-12-14'},
      ],
      'openSince': '2026-12-14T19:00:00Z',
      'openDate': '2026-12-14',
    });
    expect(attendance.inSince, DateTime.parse('2026-12-14T19:00:00Z').toLocal());
    expect(attendance.inSinceDate, '2026-12-14');
    expect(attendance.onBreakSince, isNotNull);
    expect(attendance.lastPunchNow?.kind, 'break_start');
    // Nothing of yesterday's shift is counted as today's.
    expect(attendance.workedTodayMinutes, 0);
  });
}
