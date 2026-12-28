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
DateTime? _instant(Object? value) => value is String ? DateTime.tryParse(value)?.toLocal() : null;

/// A name in English and Arabic, either of which may be missing.
class Bilingual {
  const Bilingual({this.en, this.ar});

  factory Bilingual.from(Object? value) {
    final map = _map(value);
    return Bilingual(en: _optional(map['en']), ar: _optional(map['ar']));
  }

  final String? en;
  final String? ar;

  String? inLanguage(String language) => language == 'ar' ? (ar ?? en) : (en ?? ar);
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
  const MyProfile({
    this.employment,
    this.manager,
    this.directReports = 0,
    this.managerStandIn,
    this.standingInFor = const [],
  });

  factory MyProfile.from(Object? json) {
    final map = _map(json);
    return MyProfile(
      employment: map['employment'] == null ? null : EmploymentSummary.from(map['employment']),
      manager: map['manager'] == null ? null : EmploymentSummary.from(map['manager']),
      directReports: _int(map['directReports']),
      managerStandIn: map['managerStandIn'] == null ? null : EmploymentSummary.from(map['managerStandIn']),
      standingInFor: _items(map['standingInFor']).map(StandingInFor.from).whereType<StandingInFor>().toList(),
    );
  }

  final EmploymentSummary? employment;
  final EmploymentSummary? manager;
  final int directReports;

  /// Who decides for my manager while HR's cover lasts (owner, 13 Dec 2026).
  final EmploymentSummary? managerStandIn;

  /// The approvers I stand in for right now.
  final List<StandingInFor> standingInFor;
}

/// One approver I stand in for, and when the cover ends (the instant itself is not covered).
class StandingInFor {
  const StandingInFor({required this.approver, required this.until});

  static StandingInFor? from(Json map) {
    final until = _instant(map['until']);
    if (until == null || map['approver'] == null) return null;
    return StandingInFor(approver: EmploymentSummary.from(map['approver']), until: until);
  }

  final EmploymentSummary approver;
  final DateTime until;

  /// The last day covered, in the phone's time.
  DateTime get lastDay => until.subtract(const Duration(milliseconds: 1));
}

class LeaveType {
  const LeaveType({required this.id, required this.name, required this.unit, this.code = ''});

  factory LeaveType.from(Json map) => LeaveType(
    id: _string(map['leaveTypeId']),
    name: Bilingual.from(map['name']),
    unit: _string(map['unit'], 'days'),
    code: _string(map['code']),
  );

  static List<LeaveType> list(Object? json) => _items(json).map(LeaveType.from).toList();

  final String id;
  final Bilingual name;
  final String unit;

  /// The company's short code, such as `annual` (the usual leave types' codes).
  final String code;
}

class LeaveBalance {
  const LeaveBalance({
    required this.leaveTypeId,
    required this.availableMinutes,
    this.leaveYearStart = '',
    this.leaveYearEnd = '',
    this.openingMinutes = 0,
    this.accruedMinutes = 0,
    this.carriedInMinutes = 0,
    this.consumedMinutes = 0,
    this.adjustedMinutes = 0,
    this.expiredMinutes = 0,
    this.notYetEarnedMinutes = 0,
    this.earnedByMonth = const [],
  });

  factory LeaveBalance.from(Json map) => LeaveBalance(
    leaveTypeId: _string(map['leaveTypeId']),
    availableMinutes: _int(map['availableMinutes']),
    leaveYearStart: _string(map['leaveYearStart']),
    leaveYearEnd: _string(map['leaveYearEnd']),
    openingMinutes: _int(map['openingMinutes']),
    accruedMinutes: _int(map['accruedMinutes']),
    carriedInMinutes: _int(map['carriedInMinutes']),
    consumedMinutes: _int(map['consumedMinutes']),
    adjustedMinutes: _int(map['adjustedMinutes']),
    expiredMinutes: _int(map['expiredMinutes']),
    notYetEarnedMinutes: _int(map['notYetEarnedMinutes']),
    earnedByMonth: [
      for (final month in _items(map['earnedByMonth']))
        if (_string(month['month']).isNotEmpty) (month: _string(month['month']), minutes: _int(month['earnedMinutes'])),
    ],
  );

  static List<LeaveBalance> list(Object? json) => _items(json).map(LeaveBalance.from).toList();

  final String leaveTypeId;
  final int availableMinutes;

  /// The leave year this balance is for, as civil dates (`2026-01-01`).
  final String leaveYearStart;
  final String leaveYearEnd;

  /// Given at the start of the year, and earned during it.
  final int openingMinutes;
  final int accruedMinutes;

  /// Brought over from last year.
  final int carriedInMinutes;

  /// Taken: approved leave counted against this balance.
  final int consumedMinutes;

  /// Added (or, when negative, taken off) by HR by hand.
  final int adjustedMinutes;

  /// Lapsed unused.
  final int expiredMinutes;

  /// Given for this year: at the start plus what was earned.
  int get givenMinutes => openingMinutes + accruedMinutes;

  /// Of this year's days, the part still to be earned month by month (not in [availableMinutes]).
  final int notYetEarnedMinutes;

  /// Where this year's days are earned a twelfth a month: each month (`2026-03`) with what is
  /// earned by its start, the last reaching the year's days (owner, 16 Dec 2026). Else empty.
  final List<({String month, int minutes})> earnedByMonth;

  /// What will be left at the end of the year when nothing more is taken.
  int get atYearEndMinutes => availableMinutes + notYetEarnedMinutes;
}

/// A day as a civil date (`2026-12-07`), the form leave years are written in.
String civilDate(DateTime day) =>
    '${day.year.toString().padLeft(4, '0')}-${day.month.toString().padLeft(2, '0')}-'
    '${day.day.toString().padLeft(2, '0')}';

/// The balance of one leave type for the leave year that holds [day]. Without one, the latest
/// year that has started by then, else the first listed. One card per type, never one per year
/// (owner, 7 Dec 2026: a next-year card showed "-3 days" beside this year's days).
LeaveBalance? balanceFor(List<LeaveBalance> all, String leaveTypeId, String day) {
  final ofType = all.where((b) => b.leaveTypeId == leaveTypeId).toList();
  if (ofType.isEmpty) return null;
  for (final b in ofType) {
    final holds =
        b.leaveYearStart.isNotEmpty && b.leaveYearStart.compareTo(day) <= 0 && day.compareTo(b.leaveYearEnd) <= 0;
    if (holds) return b;
  }
  final started = ofType.where((b) => b.leaveYearStart.compareTo(day) <= 0).toList()
    ..sort((a, b) => a.leaveYearStart.compareTo(b.leaveYearStart));
  return started.isNotEmpty ? started.last : ofType.first;
}

/// One balance per leave type, for the leave year that holds [day], in the order the API listed.
List<LeaveBalance> currentBalances(List<LeaveBalance> all, String day) {
  final seen = <String>{};
  final out = <LeaveBalance>[];
  for (final b in all) {
    if (!seen.add(b.leaveTypeId)) continue;
    final chosen = balanceFor(all, b.leaveTypeId, day);
    if (chosen != null) out.add(chosen);
  }
  return out;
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
    this.hourly = false,
    this.requestedAt,
    this.awaiting,
    this.approvalSteps = const [],
    this.stepDecisions = const [],
    this.comment,
    this.finalDecision,
    this.hasDocument = false,
  });

  factory LeaveRequest.from(Object? json) {
    final map = _map(json);
    final days = map['days'];
    final steps = map['approvalSteps'];
    final own = map['ownDecision'];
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
      hourly: days is List && days.any((day) => day is Map && day['portion'] == 'hours'),
      requestedAt: _instant(map['requestedAt']),
      awaiting: map['awaiting'] is String ? map['awaiting'] as String : null,
      approvalSteps: steps is List ? steps.whereType<String>().toList() : const [],
      stepDecisions: _items(map['stepDecisions']).map(StepDecision.from).toList(),
      comment: own is Map && own['comment'] is String ? own['comment'] as String : null,
      finalDecision: own is Map<String, Object?> ? StepDecision.from({...own, 'step': ''}) : null,
      hasDocument: map['hasDocument'] == true,
    );
  }

  static List<LeaveRequest> list(Object? json) => _items(json).map(LeaveRequest.from).toList();

  final String id;
  final String employmentId;
  final String leaveTypeId;

  /// A document (or several) is attached; opened through the reader's own door.
  final bool hasDocument;
  final String fromDate;
  final String toDate;
  final int totalMinutes;
  final String state;
  final int version;
  final int dayCount;

  /// Asked for from one time to another (an hourly leave type): its length reads in hours.
  final bool hourly;
  final DateTime? requestedAt;

  /// The approval step an undecided request waits on, on a rule with ordered steps.
  final String? awaiting;

  /// Who decides, in order (line_manager, hr, company_doctor); empty on a rule without named steps.
  final List<String> approvalSteps;

  /// Each step decided so far, in order, with its answer and time (own requests only).
  final List<StepDecision> stepDecisions;

  /// The approver's note on the decision in force, when there is one.
  final String? comment;

  /// The decision in force on a decided request (its step left blank).
  final StepDecision? finalDecision;

  bool get waiting => state == 'submitted' || state == 'pending_approval';

  /// Whether it is the line manager's turn (always, on a rule without ordered steps).
  bool get managersTurn => awaiting == null || awaiting == 'line_manager';
  bool get draft => state == 'draft';
  bool get approved => state == 'approved' || state == 'taken' || state == 'closed';
  bool get declined => state == 'rejected';
  bool get ended => state == 'cancelled' || state == 'withdrawn';
  bool get canWithdraw => waiting || draft;

  /// Approved leave the employee can still cancel because they came to work (owner, 8 Dec 2026):
  /// until its last day. A day already past is HR's to cancel, after checking attendance.
  bool canCancelApproved(String today) => state == 'approved' && fromDate.compareTo(today) >= 0;
}

/// One approval step's answer on the employee's own request: which step, approved or rejected, when.
class StepDecision {
  const StepDecision({required this.step, required this.decision, this.decidedAt, this.comment});

  factory StepDecision.from(Json map) => StepDecision(
    step: _string(map['step']),
    decision: _string(map['decision']),
    decidedAt: _instant(map['decidedAt']),
    comment: map['comment'] is String ? map['comment'] as String : null,
  );

  final String step;
  final String decision;
  final DateTime? decidedAt;

  /// The approver's note on this step, on a claim (Work ADR-0087).
  final String? comment;

  bool get approved => decision == 'approved';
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
      explanation: _optional(language == 'ar' ? statutory['explanationAr'] : statutory['explanationEn']),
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
    List<PayslipLine> lines(Object? value) => _items(value).map((line) => PayslipLine.from(line, language)).toList();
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

/// A payslip as a formal document (owner, 8 Dec 2026): the payslip, the employee's details as the
/// API gives them (any may be missing), names for the line codes, and whether a company logo is set.
class PayslipDocument {
  const PayslipDocument({
    required this.payslip,
    required this.lineNames,
    required this.hasLogo,
    this.companyName,
    this.employmentNumber,
    this.employeeName,
    this.hireDate,
    this.department,
    this.position,
    this.workSite,
    this.remote = false,
    this.attendedDays,
    this.periodCode = '',
  });

  factory PayslipDocument.from(Object? json, String language) {
    final map = _map(json);
    final header = _map(map['header']);
    String? name(Object? value) {
      final names = _map(value);
      return _optional(names[language]) ?? _optional(names[language == 'ar' ? 'en' : 'ar']);
    }

    final names = _map(map['lineNames']);
    final payslip = _map(map['payslip']);
    final days = header['attendedDays'];
    return PayslipDocument(
      payslip: Payslip.from(payslip, language),
      periodCode: _string(payslip['periodCode']),
      lineNames: {
        for (final entry in names.entries)
          if (name(entry.value) != null) entry.key: name(entry.value)!,
      },
      hasLogo: map['hasLogo'] == true,
      companyName: name(header['companyName']),
      employmentNumber: _optional(header['employmentNumber']),
      employeeName: name(header['employeeName']),
      hireDate: _optional(header['hireDate']),
      department: name(header['department']),
      position: name(header['position']),
      workSite: _optional(header['workSite']),
      remote: header['remote'] == true,
      attendedDays: days is num ? days.toInt() : null,
    );
  }

  final Payslip payslip;
  final String periodCode;
  final Map<String, String> lineNames;
  final bool hasLogo;
  final String? companyName;
  final String? employmentNumber;
  final String? employeeName;
  final String? hireDate;
  final String? department;
  final String? position;
  final String? workSite;
  final bool remote;
  final int? attendedDays;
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
    this.lateMinutes = 0,
    this.earlyLeaveMinutes = 0,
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
    lateMinutes: _int(map['lateMinutes']),
    earlyLeaveMinutes: _int(map['earlyLeaveMinutes']),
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

  /// Minutes late and minutes left early past the grace HR set: the server's calculation decides
  /// both (owner, 16 Dec 2026), so the app never guesses from the shift times. 0 when on time.
  final int lateMinutes;
  final int earlyLeaveMinutes;

  bool get late => lateMinutes > 0;
  bool get leftEarly => earlyLeaveMinutes > 0;

  bool get onLeave => leaveState == 'applied';
  bool get restDay => dayKind == 'rest' || dayKind == 'holiday';
}

class Punch {
  const Punch({required this.kind, required this.at, this.offline = false, this.purpose, this.date = ''});

  factory Punch.from(Json map) => Punch(
    kind: _string(map['kind']),
    at: _instant(map['occurredAt']) ?? DateTime.now(),
    offline: map['capturedOffline'] == true,
    purpose: map['purpose'] is String ? map['purpose'] as String : null,
    date: _string(map['attendanceDate']),
  );

  final String kind;

  /// The attendance date the server put the punch on, `YYYY-MM-DD`: an overnight shift's morning
  /// punches stay on the evening before.
  final String date;

  /// What it was for, when not ordinary work: `hourly_leave` or `overtime` (6 Dec 2026).
  final String? purpose;
  final DateTime at;
  final bool offline;
}

/// A day before today with a punch missing (owner, 9 Dec 2026).
class MissedPunch {
  const MissedPunch({required this.date, required this.kind});

  factory MissedPunch.from(Json map) => MissedPunch(date: _string(map['attendanceDate']), kind: _string(map['kind']));

  /// The civil date, `YYYY-MM-DD`.
  final String date;

  /// `missing_clock_in` or `missing_clock_out`.
  final String kind;

  bool get clockOut => kind == 'missing_clock_out';
}

/// The employee's own request to HR to add a missed punch (owner, 10 Dec 2026).
class FixRequest {
  const FixRequest({
    required this.id,
    required this.date,
    required this.punchKind,
    required this.at,
    required this.reason,
    required this.state,
    required this.version,
    this.decisionNote,
  });

  factory FixRequest.from(Json map) => FixRequest(
    id: _string(map['correctionId']),
    date: _string(map['attendanceDate']),
    punchKind: _string(map['punchKind']),
    at: _instant(map['occurredAt']) ?? DateTime.now(),
    reason: _string(map['reason']),
    state: _string(map['state']),
    version: _int(map['version']),
    decisionNote: map['decisionNote'] is String ? map['decisionNote'] as String : null,
  );

  final String id;
  final String date;

  /// `clock_in` or `clock_out`.
  final String punchKind;
  final DateTime at;
  final String reason;

  /// `requested` (waiting for HR), `applied` (approved), `rejected` or `withdrawn`.
  final String state;
  final int version;
  final String? decisionNote;

  bool get clockOut => punchKind == 'clock_out';
  bool get waiting => state == 'requested';
}

class MyAttendance {
  const MyAttendance({
    required this.linked,
    required this.today,
    required this.days,
    required this.punches,
    this.locationRequired = false,
    this.workFromHomeToday = false,
    this.missedPunches = const [],
    this.fixRequests = const [],
    this.requestDays = 7,
    this.requestsPerMonth = 5,
    this.requestsUsed = 0,
    this.openSince,
    this.openDate,
  });

  factory MyAttendance.from(Object? json) {
    final map = _map(json);
    final days = map['days'];
    final punches = map['recentPunches'];
    final missed = map['missedPunches'];
    final requests = map['ownRequests'];
    final allowance = _map(map['requestAllowance']);
    return MyAttendance(
      linked: map['linked'] == true,
      today: _string(map['today']),
      days: days is List ? days.whereType<Map<String, Object?>>().map(AttendanceDay.from).toList() : const [],
      punches: punches is List ? punches.whereType<Map<String, Object?>>().map(Punch.from).toList() : const [],
      locationRequired: map['locationRequired'] == true,
      workFromHomeToday: map['workFromHomeToday'] == true,
      missedPunches: missed is List
          ? missed.whereType<Map<String, Object?>>().map(MissedPunch.from).toList()
          : const [],
      fixRequests: requests is List
          ? requests.whereType<Map<String, Object?>>().map(FixRequest.from).toList()
          : const [],
      requestDays: allowance['days'] is num ? _int(allowance['days']) : 7,
      requestsPerMonth: allowance['perMonth'] is num ? _int(allowance['perMonth']) : 5,
      requestsUsed: _int(allowance['usedThisMonth']),
      openSince: _instant(map['openSince']),
      openDate: _optional(map['openDate']),
    );
  }

  /// The same, with these days: a period longer than one read is put together from several.
  MyAttendance withDays(List<AttendanceDay> days) => MyAttendance(
    linked: linked,
    today: today,
    days: days,
    punches: punches,
    locationRequired: locationRequired,
    workFromHomeToday: workFromHomeToday,
    missedPunches: missedPunches,
    fixRequests: fixRequests,
    requestDays: requestDays,
    requestsPerMonth: requestsPerMonth,
    requestsUsed: requestsUsed,
    openSince: openSince,
    openDate: openDate,
  );

  /// The person's own requests to HR to fix a missed punch, newest first (owner, 10 Dec 2026).
  final List<FixRequest> fixRequests;

  /// How far back a request may go, and how many a month allows.
  final int requestDays;
  final int requestsPerMonth;
  final int requestsUsed;

  int get requestsLeft => (requestsPerMonth - requestsUsed).clamp(0, requestsPerMonth);

  /// Whether HR already has an open request for this day and punch.
  bool asked(String date, {required bool clockOut}) =>
      fixRequests.any((r) => r.waiting && r.date == date && r.clockOut == clockOut);

  /// Missed punches the employee has not asked HR about yet (owner test, 13 Dec 2026: once asked,
  /// the alert, the button and the bell stop asking again).
  List<MissedPunch> get unasked => missedPunches.where((one) => !asked(one.date, clockOut: one.clockOut)).toList();

  /// Every missed punch already has a request waiting for HR.
  bool get allMissedAsked => missedPunches.isNotEmpty && unasked.isEmpty;

  final bool linked;

  /// Days before today with a clock-in or clock-out missing and not yet fixed by HR (owner, 9 Dec
  /// 2026): shown on Home and under the bell until HR fixes them.
  final List<MissedPunch> missedPunches;

  /// Today is an approved day of work from home: clocking in needs no work site.
  final bool workFromHomeToday;

  /// The company checks where this person clocks in (a work site's area): a clock-in or clock-out
  /// without the phone's location, or outside the area, is refused by the server.
  final bool locationRequired;
  final String today;
  final List<AttendanceDay> days;
  final List<Punch> punches;

  AttendanceDay? get todayRecord {
    for (final day in days) {
      if (day.date == today) return day;
    }
    return null;
  }

  /// The server's answer to "at work now?" (owner test, 15 Dec 2026): the clock-in still open and
  /// the date it belongs to. A clock-in forgotten on an earlier day is not open, so the app neither
  /// offers to close it nor counts its hours into today; a shift through midnight still is.
  final DateTime? openSince;
  final String? openDate;

  /// The punches of today's attendance date, in order.
  List<Punch> get todaysPunches => punches.where((p) => p.date == today).toList();

  /// The punches of the stretch of work still open, earliest first; empty when not at work.
  List<Punch> get _openPunches {
    if (openSince != null) {
      return punches.where((p) => !p.at.isBefore(openSince!)).toList();
    }
    // Nothing open from an earlier day: only today's own punches can be (also what a server from
    // before 15 Dec 2026, which does not send `openSince`, is read as).
    final mine = todaysPunches;
    if (mine.isEmpty || mine.last.kind == 'clock_out') return const [];
    final from = mine.lastIndexWhere((p) => p.kind == 'clock_in');
    return from < 0 ? const [] : mine.sublist(from);
  }

  /// At work since this clock-in; null when not at work.
  DateTime? get inSince {
    final open = _openPunches;
    return open.isEmpty ? null : open.first.at;
  }

  /// The attendance date of the open stretch: today, or yesterday for a shift through midnight.
  String? get inSinceDate {
    final open = _openPunches;
    return open.isEmpty ? null : (openDate ?? open.first.date);
  }

  /// On a break now: since when.
  DateTime? get onBreakSince {
    final open = _openPunches;
    return open.isNotEmpty && open.last.kind == 'break_start' ? open.last.at : null;
  }

  /// The punch the next choice follows from: the last one of the open stretch, or a clock-out of
  /// today (to come back from hourly leave). A clock-in left open on an earlier day is not one:
  /// the next punch is a new clock-in, never a clock-out for yesterday.
  Punch? get lastPunchNow {
    final open = _openPunches;
    if (open.isNotEmpty) return open.last;
    final mine = todaysPunches;
    return mine.isNotEmpty && mine.last.kind == 'clock_out' ? mine.last : null;
  }

  /// Minutes worked today, as the server counts the day: first in, last out (owner, 22 Dec 2026).
  /// From today's first clock-in or clock-out to its latest punch, less the breaks already closed.
  /// A single punch counts nothing yet (owner, 15 Dec 2026), and nothing from another day is counted.
  int get workedTodayMinutes {
    final clock = todaysPunches.where((p) => p.kind == 'clock_in' || p.kind == 'clock_out').toList();
    if (clock.length < 2 || !clock.last.at.isAfter(clock.first.at)) return 0;
    final first = clock.first.at;
    final last = clock.last.at;
    var breaks = 0;
    DateTime? breakFrom;
    for (final punch in todaysPunches) {
      if (punch.at.isBefore(first) || punch.at.isAfter(last)) continue;
      if (punch.kind == 'break_start') {
        breakFrom = punch.at;
      } else if (punch.kind == 'break_end' && breakFrom != null) {
        final minutes = punch.at.difference(breakFrom).inMinutes;
        if (minutes > 0) breaks += minutes;
        breakFrom = null;
      }
    }
    final total = last.difference(first).inMinutes - breaks;
    return total > 0 ? total : 0;
  }
}

// -------------------------------------------------------------------------------------------------
// My profile (`GET /me/profile`): only what is in force today, never an identifier or an id.

/// My job (owner, 28 Dec 2026): the grade HR gave me, my contract type and the day I joined.
class OwnJob {
  const OwnJob({this.grade = const Bilingual(), this.contractTypeCode, this.joinedOn});

  factory OwnJob.from(Json map) => OwnJob(
    grade: Bilingual.from(map['grade']),
    contractTypeCode: _optional(map['contractTypeCode']),
    joinedOn: _optional(map['joinedOn']),
  );

  final Bilingual grade;

  /// `indefinite` or `fixed-term`.
  final String? contractTypeCode;

  /// The first day I ever worked here (a rehire keeps it), as `yyyy-mm-dd`.
  final String? joinedOn;
}

/// My bank account for salary transfers (`GET /me/payroll/bank-account`), as HR recorded it.
class OwnBankAccount {
  const OwnBankAccount({
    required this.recorded,
    this.iban,
    this.accountHolder,
    this.bankName,
    this.branchName,
    this.accountNumber,
  });

  factory OwnBankAccount.from(Object? json) {
    final map = _map(json);
    return OwnBankAccount(
      recorded: map['recorded'] == true,
      iban: _optional(map['iban']),
      accountHolder: _optional(map['accountHolder']),
      bankName: _optional(map['bankName']),
      branchName: _optional(map['branchName']),
      accountNumber: _optional(map['accountNumber']),
    );
  }

  final bool recorded;
  final String? iban;
  final String? accountHolder;
  final String? bankName;
  final String? branchName;
  final String? accountNumber;
}

class OwnContact {
  const OwnContact({required this.channel, required this.purpose, required this.value, this.primary = false});

  factory OwnContact.from(Json map) => OwnContact(
    channel: _string(map['channel']),
    purpose: _string(map['purpose']),
    value: _string(map['value']),
    primary: map['isPrimary'] == true,
  );

  /// `email`, `mobile`, `telephone`, ...
  final String channel;
  final String purpose;
  final String value;
  final bool primary;
}

class OwnAddress {
  const OwnAddress({
    required this.kind,
    required this.lines,
    required this.city,
    required this.countryCode,
    this.region = const Bilingual(),
    this.postalCode,
  });

  factory OwnAddress.from(Json map) {
    final lines = map['lines'];
    return OwnAddress(
      kind: _string(map['kind']),
      lines: lines is List ? lines.map(Bilingual.from).toList() : const [],
      city: Bilingual.from(map['city']),
      region: Bilingual.from(map['region']),
      postalCode: _optional(map['postalCode']),
      countryCode: _string(map['countryCode']),
    );
  }

  final String kind;
  final List<Bilingual> lines;
  final Bilingual city;
  final Bilingual region;
  final String? postalCode;
  final String countryCode;
}

class OwnEmergencyContact {
  const OwnEmergencyContact({
    required this.name,
    required this.relationshipCode,
    required this.telephone,
    this.alternateTelephone,
    this.email,
    this.priority = 1,
  });

  factory OwnEmergencyContact.from(Json map) => OwnEmergencyContact(
    name: Bilingual.from(map['name']),
    relationshipCode: _string(map['relationshipCode']),
    telephone: _string(map['telephone']),
    alternateTelephone: _optional(map['alternateTelephone']),
    email: _optional(map['email']),
    priority: _int(map['priority']),
  );

  final Bilingual name;
  final String relationshipCode;
  final String telephone;
  final String? alternateTelephone;
  final String? email;
  final int priority;
}

/// A school or university, a past job, or a certificate.
class OwnHistory {
  const OwnHistory({
    required this.organizationName,
    required this.title,
    this.fieldOfStudy = const Bilingual(),
    this.fromDate,
    this.toDate,
    this.expiresOn,
  });

  factory OwnHistory.from(Json map) => OwnHistory(
    organizationName: Bilingual.from(map['organizationName']),
    title: Bilingual.from(map['title']),
    fieldOfStudy: Bilingual.from(map['fieldOfStudy']),
    fromDate: _optional(map['fromDate']),
    toDate: _optional(map['toDate']),
    expiresOn: _optional(map['expiresOn']),
  );

  static List<OwnHistory> list(Object? value) =>
      value is List ? value.whereType<Map<String, Object?>>().map(OwnHistory.from).toList() : const [];

  final Bilingual organizationName;
  final Bilingual title;
  final Bilingual fieldOfStudy;
  final String? fromDate;
  final String? toDate;
  final String? expiresOn;
}

class OwnProfile {
  const OwnProfile({
    required this.linked,
    this.personNumber,
    this.legalName = const Bilingual(),
    this.preferredName = const Bilingual(),
    this.contacts = const [],
    this.addresses = const [],
    this.emergencyContacts = const [],
    this.education = const [],
    this.experience = const [],
    this.certificates = const [],
    this.job,
  });

  factory OwnProfile.from(Object? json) {
    final map = _map(json);
    List<T> rows<T>(String key, T Function(Json) read) {
      final value = map[key];
      return value is List ? value.whereType<Map<String, Object?>>().map(read).toList() : const [];
    }

    return OwnProfile(
      linked: map['linked'] == true,
      personNumber: _optional(map['personNumber']),
      legalName: Bilingual.from(map['legalName']),
      preferredName: Bilingual.from(map['preferredName']),
      contacts: rows('contacts', OwnContact.from),
      addresses: rows('addresses', OwnAddress.from),
      emergencyContacts: rows('emergencyContacts', OwnEmergencyContact.from)
        ..sort((a, b) => a.priority.compareTo(b.priority)),
      education: OwnHistory.list(map['education']),
      experience: OwnHistory.list(map['experience']),
      certificates: OwnHistory.list(map['certificates']),
      job: map['job'] is Map ? OwnJob.from(_map(map['job'])) : null,
    );
  }

  /// My job at the company (owner, 28 Dec 2026): grade, contract type and joining date.
  final OwnJob? job;

  final bool linked;
  final String? personNumber;
  final Bilingual legalName;
  final Bilingual preferredName;
  final List<OwnContact> contacts;
  final List<OwnAddress> addresses;
  final List<OwnEmergencyContact> emergencyContacts;
  final List<OwnHistory> education;
  final List<OwnHistory> experience;
  final List<OwnHistory> certificates;
}

// -------------------------------------------------------------------------------------------------
// My letters (`GET /me/letters`, `POST /me/letters/requests`).

/// A letter HR lets employees ask for, such as a salary certificate.
class LetterType {
  const LetterType({required this.id, required this.name, required this.category, this.needsApproval = false});

  factory LetterType.from(Json map) => LetterType(
    id: _string(map['letterTemplateId']),
    name: Bilingual.from(map['name']),
    category: _string(map['category']),
    needsApproval: map['requiresApproval'] == true,
  );

  final String id;
  final Bilingual name;
  final String category;
  final bool needsApproval;
}

class LetterRequest {
  const LetterRequest({
    required this.id,
    required this.name,
    required this.status,
    required this.locale,
    this.requestedAt,
    this.purpose,
    this.referenceNumber,
    this.issuedAt,
  });

  factory LetterRequest.from(Json map) => LetterRequest(
    id: _string(map['letterRequestId']),
    name: Bilingual.from(map['name']),
    status: _string(map['status']),
    locale: _string(map['locale'], 'en'),
    requestedAt: _instant(map['requestedAt']),
    purpose: _optional(map['purpose']),
    referenceNumber: _optional(map['referenceNumber']),
    issuedAt: _instant(map['issuedAt']),
  );

  final String id;
  final Bilingual name;
  final String status;
  final String locale;
  final DateTime? requestedAt;
  final String? purpose;
  final String? referenceNumber;
  final DateTime? issuedAt;

  bool get waiting => status == 'requested' || status == 'pending_approval';
  bool get preparing => status == 'approved' || status == 'generating' || status == 'generated' || status == 'failed';
  bool get ready => status == 'issued';
  bool get declined => status == 'rejected';
  bool get ended => status == 'cancelled' || status == 'superseded';
}

class OwnLetters {
  const OwnLetters({required this.linked, this.types = const [], this.requests = const []});

  factory OwnLetters.from(Object? json) {
    final map = _map(json);
    final types = map['types'];
    final requests = map['requests'];
    return OwnLetters(
      linked: map['linked'] == true,
      types: types is List ? types.whereType<Map<String, Object?>>().map(LetterType.from).toList() : const [],
      requests: requests is List
          ? requests.whereType<Map<String, Object?>>().map(LetterRequest.from).toList()
          : const [],
    );
  }

  final bool linked;
  final List<LetterType> types;
  final List<LetterRequest> requests;
}

// -------------------------------------------------------------------------------------------------
// My devices (Identity `GET account/sessions`).

class SignedInDevice {
  const SignedInDevice({
    required this.id,
    required this.device,
    required this.current,
    this.signedInAt,
    this.lastActiveAt,
  });

  factory SignedInDevice.from(Json map) => SignedInDevice(
    id: _string(map['id']),
    device: _string(map['device'], 'Unknown device'),
    current: map['current'] == true,
    signedInAt: _instant(map['signed_in_at']),
    lastActiveAt: _instant(map['last_active_at']),
  );

  static List<SignedInDevice> list(Object? value) =>
      value is List ? value.whereType<Map<String, Object?>>().map(SignedInDevice.from).toList() : const [];

  final String id;

  /// Identity's fixed vocabulary: "Android", "Chrome on Windows", "Unknown device", ...
  final String device;
  final bool current;
  final DateTime? signedInAt;
  final DateTime? lastActiveAt;
}

/// A kind of overtime or reimbursement claim the company offers (Work ADR-0087).
class ClaimType {
  const ClaimType({
    required this.id,
    required this.kind,
    required this.name,
    this.attachmentRequired = false,
    this.currency,
  });

  factory ClaimType.from(Object? json) {
    final map = _map(json);
    return ClaimType(
      id: _string(map['claimTypeId']),
      kind: _string(map['kind']),
      name: Bilingual.from(map['name']),
      attachmentRequired: map['attachmentRequired'] == true,
      currency: _optional(map['currency']),
    );
  }

  static List<ClaimType> list(Object? json) => _items(json).map(ClaimType.from).toList();

  final String id;

  /// `overtime` or `expense`.
  final String kind;
  final Bilingual name;
  final bool attachmentRequired;
  final String? currency;
}

/// One overtime claim or reimbursement request. Approval only: an approved one is paid by HR.
/// One file on a leave request or claim: its id and name, never its content.
class AttachedFile {
  const AttachedFile({required this.id, required this.name, required this.mediaType});

  factory AttachedFile.from(Object? json) {
    final map = _map(json);
    return AttachedFile(
      id: _string(map['attachmentId']),
      name: _string(map['fileName']),
      mediaType: _string(map['mediaType']),
    );
  }

  static List<AttachedFile> list(Object? json) => _items(json).map(AttachedFile.from).toList();

  final String id;
  final String name;
  final String mediaType;

  bool get pdf => mediaType == 'application/pdf';
}

class Claim {
  const Claim({
    required this.id,
    required this.kind,
    required this.workDate,
    required this.state,
    required this.version,
    this.employmentId = '',
    this.typeName = const Bilingual(),
    this.startTime,
    this.endTime,
    this.minutes = 0,
    this.amount,
    this.currency,
    this.project,
    this.note,
    this.awaiting,
    this.approvalSteps = const [],
    this.stepDecisions = const [],
    this.hasDocument = false,
    this.documents = const [],
    this.requestedAt,
  });

  factory Claim.from(Object? json) {
    final map = _map(json);
    final steps = map['approvalSteps'];
    return Claim(
      id: _string(map['claimId']),
      employmentId: _string(map['employmentId']),
      kind: _string(map['kind']),
      workDate: _string(map['workDate']),
      state: _string(map['state']),
      version: _int(map['version']),
      typeName: Bilingual.from(map['typeName']),
      startTime: _optional(map['startTime']),
      endTime: _optional(map['endTime']),
      minutes: _int(map['minutes']),
      amount: _optional(map['amount']),
      currency: _optional(map['currency']),
      project: _optional(map['project']),
      note: _optional(map['note']),
      awaiting: _optional(map['awaiting']),
      approvalSteps: steps is List ? steps.whereType<String>().toList() : const [],
      stepDecisions: _items(map['decisions']).map(StepDecision.from).toList(),
      hasDocument: map['hasDocument'] == true,
      documents: AttachedFile.list(map['documents']),
      requestedAt: _instant(map['requestedAt']),
    );
  }

  static List<Claim> list(Object? json) => _items(json).map(Claim.from).toList();

  final String id;
  final String employmentId;
  final String kind;
  final String workDate;
  final String state;
  final int version;
  final Bilingual typeName;
  final String? startTime;
  final String? endTime;
  final int minutes;
  final String? amount;
  final String? currency;
  final String? project;
  final String? note;

  /// The approval step a waiting claim is on (line_manager or hr).
  final String? awaiting;

  /// Who decides, in order, as the claim's type named them when it was made (Work ADR-0087).
  final List<String> approvalSteps;

  /// Each step decided so far, in order, with its answer, time and note.
  final List<StepDecision> stepDecisions;
  final bool hasDocument;

  /// Every file on the claim, by name (owner, 8 Dec 2026: several files).
  final List<AttachedFile> documents;
  final DateTime? requestedAt;

  bool get waiting => state == 'pending_approval';
  bool get approved => state == 'approved';
  bool get declined => state == 'rejected';
  bool get canWithdraw => waiting;

  /// Whether the direct manager decides now.
  bool get managersTurn => waiting && awaiting == 'line_manager';

  /// The latest approver's note, when they left one.
  String? get comment {
    for (final decision in stepDecisions.reversed) {
      final note = decision.comment?.trim();
      if (note != null && note.isNotEmpty) return note;
    }
    return null;
  }
}

/// An amount the Loans module sends in minor units (`"150000"` with exponent 3), as the exact
/// decimal the rest of the app shows (`"150.000"`); never re-calculated with doubles.
Money moneyFromMinor(Object? json) {
  final map = _map(json);
  final minor = _string(map['amountMinor'], '0');
  final exponent = _int(map['currencyExponent']);
  final currency = _string(map['currencyCode']);
  final negative = minor.startsWith('-');
  final digits = (negative ? minor.substring(1) : minor).padLeft(exponent + 1, '0');
  final whole = digits.substring(0, digits.length - exponent);
  final text = exponent == 0 ? whole : '$whole.${digits.substring(digits.length - exponent)}';
  return Money(amount: negative ? '-$text' : text, currency: currency);
}

/// One month of a loan's schedule: taken by a finalized payroll, or still due.
class LoanMonth {
  const LoanMonth({required this.period, required this.amount, required this.taken});

  final String period;
  final Money amount;
  final bool taken;
}

/// One of the reader's loans or salary advances, as `GET /me/loans` answers it.
class OwnLoan {
  const OwnLoan({
    required this.id,
    required this.kind,
    required this.state,
    required this.amount,
    required this.instalmentCount,
    required this.instalment,
    required this.repaymentsKnown,
    this.repaid,
    this.remaining,
    this.months = const [],
  });

  factory OwnLoan.from(Json map) {
    List<LoanMonth> months(Object? value, bool taken) => _items(
      value,
    ).map((m) => LoanMonth(period: _string(m['period']), amount: moneyFromMinor(m['amount']), taken: taken)).toList();
    final known = map['repaymentsKnown'] == true;
    return OwnLoan(
      id: _string(map['loanId']),
      kind: _string(map['kind']),
      state: _string(map['state']),
      amount: moneyFromMinor(map['amount']),
      instalmentCount: _int(map['instalmentCount']),
      instalment: moneyFromMinor(map['instalment']),
      repaymentsKnown: known,
      repaid: known ? moneyFromMinor(map['repaid']) : null,
      remaining: known ? moneyFromMinor(map['remaining']) : null,
      months: [...months(map['repayments'], true), ...months(map['upcoming'], false)],
    );
  }

  static List<OwnLoan> list(Object? json) => _items(json).map(OwnLoan.from).toList();

  final String id;

  /// `loan` or `advance`.
  final String kind;

  /// `active` or `cancelled`.
  final String state;
  final Money amount;
  final int instalmentCount;
  final Money instalment;

  /// False when payroll could not say what was repaid; then [repaid] and [remaining] are null.
  final bool repaymentsKnown;
  final Money? repaid;
  final Money? remaining;
  final List<LoanMonth> months;
}

/// One company announcement meant for the reader, as `GET /me/announcements` answers it (owner,
/// 8 Dec 2026). [read] is the reader's own mark; nobody else ever sees it.
class Announcement {
  const Announcement({
    required this.id,
    required this.title,
    required this.body,
    required this.sentAt,
    required this.read,
  });

  factory Announcement.from(Json map) => Announcement(
    id: _string(map['announcementId']),
    title: Bilingual.from(map['title']),
    body: Bilingual.from(map['body']),
    sentAt: _instant(map['sentAt']) ?? DateTime.now(),
    read: map['read'] == true,
  );

  static List<Announcement> list(Object? json) => _items(json).map(Announcement.from).toList();

  final String id;
  final Bilingual title;
  final Bilingual body;
  final DateTime sentAt;
  final bool read;

  Announcement opened() => Announcement(id: id, title: title, body: body, sentAt: sentAt, read: true);
}
