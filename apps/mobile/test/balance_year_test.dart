import 'package:flutter_test/flutter_test.dart';
import 'package:munaxa_work/src/api/models.dart';

void main() {
  const thisYear = LeaveBalance(
    leaveTypeId: 'annual',
    availableMinutes: 31 * 480,
    leaveYearStart: '2026-01-01',
    leaveYearEnd: '2026-12-31',
  );
  const nextYear = LeaveBalance(
    leaveTypeId: 'annual',
    availableMinutes: -3 * 480,
    leaveYearStart: '2027-01-01',
    leaveYearEnd: '2027-12-31',
  );
  const sick = LeaveBalance(leaveTypeId: 'sick', availableMinutes: 13 * 480);

  test('one card per leave type, for the year that holds today', () {
    final cards = currentBalances([nextYear, sick, thisYear], '2026-12-07');
    expect(cards, [thisYear, sick]);
  });

  test('a request is checked against the year of its first day', () {
    expect(balanceFor([nextYear, thisYear], 'annual', '2026-12-20'), thisYear);
    expect(balanceFor([nextYear, thisYear], 'annual', '2027-01-05'), nextYear);
    expect(balanceFor([nextYear, thisYear], 'other', '2026-12-20'), isNull);
  });
}
