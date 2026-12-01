/// The Work API's answers, as the app reads them. Every field is checked, never assumed: an
/// unexpected shape becomes an empty value, not a crash.
library;

typedef Json = Map<String, Object?>;

Json _map(Object? value) => value is Map<String, Object?> ? value : const {};

List<Json> _items(Object? value) {
  final list = value is Map<String, Object?> ? value['items'] : value;
  return list is List ? list.whereType<Map<String, Object?>>().toList() : const [];
}

String _string(Object? value, [String fallback = '']) => value is String ? value : fallback;
String? _optional(Object? value) => value is String && value.isNotEmpty ? value : null;
int _int(Object? value) => value is num ? value.toInt() : int.tryParse('$value') ?? 0;
DateTime? _instant(Object? value) =>
    value is String ? DateTime.tryParse(value)?.toLocal() : null;

/// A name in English and Arabic, either of which may be missing.
class Bilingual {
  const Bilingual({this.en, this.ar});

  factory Bilingual.from(Object? value) {
    final map = _map(value);
    return Bilingual(en: _optional(map['en']), ar: _optional(map['ar']));
  }

  final String? en;
  final String? ar;

  String? inLanguage(String language) =>
      language == 'ar' ? (ar ?? en) : (en ?? ar);
}

class SessionProfile {
  const SessionProfile({
    required this.grants,
    this.displayName = const Bilingual(),
    this.organizationName = const Bilingual(),
    this.preferredLanguage,
  });

  factory SessionProfile.from(Object? json) {
    final map = _map(json);
    final grants = map['grants'];
    return SessionProfile(
      grants: grants is List ? grants.whereType<String>().toSet() : const {},
      displayName: Bilingual.from(map['displayName']),
      organizationName: Bilingual.from(map['organizationName']),
      preferredLanguage: _optional(map['preferredLanguage']),
    );
  }

  final Set<String> grants;
  final Bilingual displayName;
  final Bilingual organizationName;
  final String? preferredLanguage;

  bool can(String permission) => grants.contains(permission);
}

class EmploymentSummary {
  const EmploymentSummary({required this.employmentId, this.number, this.name = const Bilingual()});

  factory EmploymentSummary.from(Object? json) {
    final map = _map(json);
    return EmploymentSummary(
      employmentId: _string(map['employmentId']),
      number: _optional(map['employmentNumber']),
      name: Bilingual.from(map['name']),
    );
  }

  final String employmentId;
  final String? number;
  final Bilingual name;
}

class MyProfile {
  const MyProfile({this.employment, this.manager, this.directReports = 0});

  factory MyProfile.from(Object? json) {
    final map = _map(json);
    return MyProfile(
      employment: map['employment'] == null ? null : EmploymentSummary.from(map['employment']),
      manager: map['manager'] == null ? null : EmploymentSummary.from(map['manager']),
      directReports: _int(map['directReports']),
    );
  }

  final EmploymentSummary? employment;
  final EmploymentSummary? manager;
  final int directReports;
}

class LeaveType {
  const LeaveType({required this.id, required this.name, required this.unit});

  factory LeaveType.from(Json map) => LeaveType(
        id: _string(map['leaveTypeId']),
        name: Bilingual.from(map['name']),
        unit: _string(map['unit'], 'days'),
      );

  static List<LeaveType> list(Object? json) => _items(json).map(LeaveType.from).toList();

  final String id;
  final Bilingual name;
  final String unit;
}

class LeaveBalance {
  const LeaveBalance({required this.leaveTypeId, required this.availableMinutes});

  factory LeaveBalance.from(Json map) => LeaveBalance(
        leaveTypeId: _string(map['leaveTypeId']),
        availableMinutes: _int(map['availableMinutes']),
      );

  static List<LeaveBalance> list(Object? json) => _items(json).map(LeaveBalance.from).toList();

  final String leaveTypeId;
  final int availableMinutes;
}

class LeaveRequest {
  const LeaveRequest({
    required this.id,
    required this.employmentId,
    required this.leaveTypeId,
    required this.fromDate,
    required this.toDate,
    required this.totalMinutes,
    required this.state,
    required this.version,
    this.dayCount = 0,
  });

  factory LeaveRequest.from(Object? json) {
    final map = _map(json);
    final days = map['days'];
    return LeaveRequest(
      id: _string(map['leaveRequestId']),
      employmentId: _string(map['employmentId']),
      leaveTypeId: _string(map['leaveTypeId']),
      fromDate: _string(map['fromDate']),
      toDate: _string(map['toDate']),
      totalMinutes: _int(map['totalMinutes']),
      state: _string(map['state']),
      version: _int(map['version']),
      dayCount: days is List ? days.length : 0,
    );
  }

  static List<LeaveRequest> list(Object? json) => _items(json).map(LeaveRequest.from).toList();

  final String id;
  final String employmentId;
  final String leaveTypeId;
  final String fromDate;
  final String toDate;
  final int totalMinutes;
  final String state;
  final int version;
  final int dayCount;

  bool get waiting => state == 'submitted' || state == 'pending_approval';
  bool get draft => state == 'draft';
  bool get approved => state == 'approved' || state == 'taken' || state == 'closed';
  bool get declined => state == 'rejected';
  bool get ended => state == 'cancelled' || state == 'withdrawn';
  bool get canWithdraw => waiting || draft;
}

class Money {
  const Money({required this.amount, required this.currency});

  factory Money.from(Object? json) {
    final map = _map(json);
    return Money(amount: _string(map['amount'], '0'), currency: _string(map['currencyCode']));
  }

  /// The exact decimal the API computed (`"1184.500"`); never re-calculated on the phone.
  final String amount;
  final String currency;
}

class PayslipLine {
  const PayslipLine({required this.code, required this.amount, this.explanation});

  factory PayslipLine.from(Json map, String language) {
    final statutory = _map(map['statutory']);
    return PayslipLine(
      code: _string(map['code']),
      amount: Money.from(map['amount']),
      explanation: _optional(
        language == 'ar' ? statutory['explanationAr'] : statutory['explanationEn'],
      ),
    );
  }

  final String code;
  final Money amount;
  final String? explanation;
}

class Payslip {
  const Payslip({
    required this.id,
    required this.periodStart,
    required this.periodEnd,
    required this.paymentDate,
    required this.gross,
    required this.deductions,
    required this.net,
    this.earnings = const [],
    this.deductionLines = const [],
  });

  factory Payslip.from(Object? json, [String language = 'en']) {
    final map = _map(json);
    List<PayslipLine> lines(Object? value) =>
        _items(value).map((line) => PayslipLine.from(line, language)).toList();
    return Payslip(
      id: _string(map['payrollResultId']),
      periodStart: _string(map['periodStart']),
      periodEnd: _string(map['periodEnd']),
      paymentDate: _string(map['paymentDate']),
      gross: Money.from(map['gross']),
      deductions: Money.from(map['totalDeductions']),
      net: Money.from(map['net']),
      earnings: lines(map['earnings']),
      deductionLines: lines(map['deductions']),
    );
  }

  static List<Payslip> list(Object? json) => _items(json).map(Payslip.from).toList();

  final String id;
  final String periodStart;
  final String periodEnd;
  final String paymentDate;
  final Money gross;
  final Money deductions;
  final Money net;
  final List<PayslipLine> earnings;
  final List<PayslipLine> deductionLines;
}

class AttendanceDay {
  const AttendanceDay({
    required this.date,
    required this.dayKind,
    required this.state,
    required this.workedMinutes,
    required this.expectedMinutes,
    required this.leaveState,
    this.expectedStart,
    this.expectedEnd,
    this.firstIn,
    this.lastOut,
  });

  factory AttendanceDay.from(Json map) => AttendanceDay(
        date: _string(map['attendanceDate']),
        dayKind: _string(map['dayKind']),
        state: _string(map['state']),
        workedMinutes: _int(map['workedMinutes']),
        expectedMinutes: _int(map['expectedMinutes']),
        leaveState: _string(map['leaveState']),
        expectedStart: _instant(map['expectedStartAt']),
        expectedEnd: _instant(map['expectedEndAt']),
        firstIn: _instant(map['firstInAt']),
        lastOut: _instant(map['lastOutAt']),
      );

  final String date;
  final String dayKind;
  final String state;
  final int workedMinutes;
  final int expectedMinutes;
  final String leaveState;
  final DateTime? expectedStart;
  final DateTime? expectedEnd;
  final DateTime? firstIn;
  final DateTime? lastOut;

  bool get onLeave => leaveState == 'applied';
  bool get restDay => dayKind == 'rest' || dayKind == 'holiday';
}

class Punch {
  const Punch({required this.kind, required this.at, this.offline = false});

  factory Punch.from(Json map) => Punch(
        kind: _string(map['kind']),
        at: _instant(map['occurredAt']) ?? DateTime.now(),
        offline: map['capturedOffline'] == true,
      );

  final String kind;
  final DateTime at;
  final bool offline;
}

class MyAttendance {
  const MyAttendance({
    required this.linked,
    required this.today,
    required this.days,
    required this.punches,
  });

  factory MyAttendance.from(Object? json) {
    final map = _map(json);
    final days = map['days'];
    final punches = map['recentPunches'];
    return MyAttendance(
      linked: map['linked'] == true,
      today: _string(map['today']),
      days: days is List
          ? days.whereType<Map<String, Object?>>().map(AttendanceDay.from).toList()
          : const [],
      punches: punches is List
          ? punches.whereType<Map<String, Object?>>().map(Punch.from).toList()
          : const [],
    );
  }

  final bool linked;
  final String today;
  final List<AttendanceDay> days;
  final List<Punch> punches;

  AttendanceDay? get todayRecord {
    for (final day in days) {
      if (day.date == today) return day;
    }
    return null;
  }

  /// When the last punch was a clock-in, the person is at work since then.
  DateTime? get inSince {
    if (punches.isEmpty) return null;
    final last = punches.last;
    return last.kind == 'clock_in' ? last.at : null;
  }

  /// Minutes worked today from today's punches (pairs of in and out, plus the open one).
  int workedTodayMinutes(DateTime now) {
    var total = 0;
    DateTime? openedAt;
    for (final punch in punches) {
      if (punch.kind == 'clock_in') {
        openedAt = punch.at;
      } else if (punch.kind == 'clock_out' && openedAt != null) {
        total += punch.at.difference(openedAt).inMinutes;
        openedAt = null;
      }
    }
    if (openedAt != null) total += now.difference(openedAt).inMinutes;
    return total < 0 ? 0 : total;
  }
}
