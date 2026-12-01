import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../api/models.dart';
import '../../api/work_api.dart';
import '../../app/app_state.dart';
import '../../app/punch_queue.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';
import '../widgets/leave_widgets.dart';
import 'attendance_screen.dart';
import 'ask_leave_sheet.dart';

/// What Home shows, read in one go. Each part may be missing when its read failed.
class HomeData {
  const HomeData({
    this.attendance,
    this.attendanceProblem,
    this.balances = const [],
    this.types = const [],
    this.requests = const [],
    this.latestPayslip,
    this.waitingForMe = 0,
  });

  final MyAttendance? attendance;
  final ApiResult<Object?>? attendanceProblem;
  final List<LeaveBalance> balances;
  final List<LeaveType> types;
  final List<LeaveRequest> requests;
  final Payslip? latestPayslip;
  final int waitingForMe;

  static Future<HomeData> load(AppState app) async {
    final api = app.api;
    final attendance = api.get('/me/attendance', MyAttendance.from);
    final balances = api.get('/me/leave/balances', LeaveBalance.list);
    final types = api.get('/me/leave/types', LeaveType.list);
    final requests = api.get('/me/leave/requests', LeaveRequest.list, query: {'size': '20'});
    final payslips = api.get('/me/payroll/payslips', Payslip.list, query: {'size': '1'});
    final team = app.canSeeTeam
        ? api.get('/my-team/leave/requests', LeaveRequest.list, query: {'size': '50'})
        : Future.value(const ApiOk<List<LeaveRequest>>([]));
    final a = await attendance;
    T? ok<T>(ApiResult<T> r) => r is ApiOk<T> ? r.value : null;
    final slips = ok(await payslips) ?? const [];
    return HomeData(
      attendance: ok(a),
      attendanceProblem: a is ApiOk ? null : a,
      balances: ok(await balances) ?? const [],
      types: ok(await types) ?? const [],
      requests: ok(await requests) ?? const [],
      latestPayslip: slips.isEmpty ? null : slips.first,
      waitingForMe: (ok(await team) ?? const []).where((r) => r.waiting).length,
    );
  }
}

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key, required this.openTab});

  /// Moves the bottom bar to another tab: 1 Leave, 2 Pay, 3 Team.
  final void Function(String tab) openTab;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  HomeData? _data;
  bool _stale = false;
  bool _punching = false;
  Timer? _tick;

  @override
  void initState() {
    super.initState();
    final cached = AppScope.read(context).screenCache['home'];
    if (cached is HomeData) _data = cached;
    _reload();
    // The "worked so far" line moves on while the screen is open.
    _tick = Timer.periodic(const Duration(minutes: 1), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _tick?.cancel();
    super.dispose();
  }

  Future<void> _reload() async {
    final app = AppScope.read(context);
    final data = await HomeData.load(app);
    if (!mounted) return;
    if (data.attendanceProblem is ApiSignedOut) return app.signOut();
    final offline = data.attendanceProblem is ApiUnavailable && _data?.attendance != null;
    if (!offline && data.attendance != null) app.screenCache['home'] = data;
    setState(() {
      _stale = offline;
      if (!offline) _data = data;
    });
  }

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final data = _data;
    final page = RefreshIndicator(
      color: Palette.brand,
      onRefresh: _reload,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.zero,
        children: [
          _Band(app: app),
          Transform.translate(
            offset: const Offset(0, -72),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  _ShiftCard(data: data, punching: _punching, onPunch: _punch, onRetry: _reload),
                  const SizedBox(height: 14),
                  if (data != null) _tiles(app, data),
                  if (data != null) ...[const SizedBox(height: 14), _requestsCard(app, data)],
                ],
              ),
            ),
          ),
        ],
      ),
    );
    return _stale ? Stack(children: [page, const OfflineBanner()]) : page;
  }

  Widget _tiles(AppState app, HomeData data) {
    final s = app.s;
    final annual = _mainBalance(app, data);
    final slip = data.latestPayslip;
    final week = _weekSummary(app, data.attendance);
    final tiles = <Widget>[
      _Tile(icon: Icons.event_outlined, title: s.askForLeave, detail: annual, onTap: () => _ask(data)),
      _Tile(
        icon: Icons.receipt_long_outlined,
        title: s.payslips,
        detail: slip == null
            ? s.noPayslipYet
            : s.latestPayslip(app.formats.month(slip.periodStart).split(' ').first),
        onTap: () => widget.openTab('pay'),
      ),
      _Tile(
        icon: Icons.schedule_outlined,
        title: s.myAttendance,
        detail: week,
        onTap: () =>
            Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const AttendanceScreen())),
      ),
      if (app.canSeeTeam)
        _Tile(
          icon: Icons.groups_outlined,
          title: s.approvals,
          detail: data.waitingForMe == 0 ? s.nothingWaiting : s.waitingForYou(data.waitingForMe),
          highlight: data.waitingForMe > 0,
          onTap: () => widget.openTab('team'),
        ),
    ];
    return LayoutBuilder(
      builder: (context, constraints) {
        final width = (constraints.maxWidth - 12) / 2;
        return Wrap(
          spacing: 12,
          runSpacing: 12,
          children: [for (final tile in tiles) SizedBox(width: width, child: tile)],
        );
      },
    );
  }

  String _mainBalance(AppState app, HomeData data) {
    if (data.balances.isEmpty) return app.s.noBalances;
    final balance = data.balances.first;
    final type = data.types.where((t) => t.id == balance.leaveTypeId).firstOrNull;
    final hours = app.formats.hours(balance.availableMinutes);
    final name = type?.name.inLanguage(app.language);
    return name == null ? app.s.hoursLeft(hours) : '${app.s.hoursLeft(hours)} · $name';
  }

  String _weekSummary(AppState app, MyAttendance? attendance) {
    if (attendance == null || !attendance.linked) return app.s.thisWeek;
    final worked = attendance.days.fold<int>(0, (sum, d) => sum + d.workedMinutes);
    return '${app.s.thisWeek}: ${app.formats.duration(worked)}';
  }

  Widget _requestsCard(AppState app, HomeData data) {
    final recent = data.requests.where((r) => !r.ended).take(3).toList();
    return CardBox(
      onTap: () => widget.openTab('leave'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(app.s.myRequests, style: app.type.heading()),
          const SizedBox(height: 10),
          if (recent.isEmpty) Text(app.s.noRequestsYet, style: app.type.small()),
          for (final request in recent)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: RequestRow(request: request, types: data.types, manager: app.me?.manager),
            ),
        ],
      ),
    );
  }

  Future<void> _ask(HomeData data) async {
    final sent = await showAskLeaveSheet(context, types: data.types, balances: data.balances);
    if (sent == true) await _reload();
  }

  Future<void> _punch(String kind) async {
    final app = AppScope.read(context);
    setState(() => _punching = true);
    final result = await app.punches.punch(kind);
    if (!mounted) return;
    setState(() => _punching = false);
    final s = app.s;
    switch (result.outcome) {
      case PunchOutcome.recorded:
        HapticFeedback.mediumImpact();
        showToast(context, kind == 'clock_in' ? s.clockedInNow : s.clockedOutNow);
      case PunchOutcome.savedOffline:
        HapticFeedback.mediumImpact();
        showToast(context, s.punchSavedOffline);
      case PunchOutcome.refused:
        showToast(context, s.refusal(result.reason));
    }
    await _reload();
  }
}

class _Band extends StatelessWidget {
  const _Band({required this.app});

  final AppState app;

  @override
  Widget build(BuildContext context) {
    final type = app.type;
    final company = app.profile?.organizationName.inLanguage(app.language);
    final name = app.profile?.displayName.inLanguage(app.language) ?? '';
    final today = app.formats.longDay(DateTime.now());
    return Container(
      color: Palette.band,
      padding: EdgeInsets.fromLTRB(20, MediaQuery.paddingOf(context).top + 16, 20, 92),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  app.s.appName,
                  style: type.heading(color: Palette.onBand),
                  textDirection: TextDirection.ltr,
                ),
              ),
              if (name.isNotEmpty) Initials(name),
            ],
          ),
          const SizedBox(height: 18),
          Text(company == null ? today : '$today · $company', style: type.small(color: Palette.onBandMuted)),
          const SizedBox(height: 6),
          Semantics(
            header: true,
            child: Text(
              app.firstName.isEmpty ? app.s.helloNoName : app.s.hello(app.firstName),
              style: type.display(color: Palette.onBand),
            ),
          ),
        ],
      ),
    );
  }
}

class _ShiftCard extends StatelessWidget {
  const _ShiftCard({
    required this.data,
    required this.punching,
    required this.onPunch,
    required this.onRetry,
  });

  final HomeData? data;
  final bool punching;
  final void Function(String kind) onPunch;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;
    final f = app.formats;
    final attendance = data?.attendance;
    if (data == null) {
      return const Skeleton(blocks: [180]);
    }
    if (attendance == null) {
      return CardBox(
        radius: 18,
        shadow: true,
        child: StatusPanel(message: problemText(app, data!.attendanceProblem!), onRetry: onRetry),
      );
    }
    if (!attendance.linked) {
      return CardBox(radius: 18, shadow: true, child: Text(s.notLinked, style: type.body()));
    }
    final pending = app.punches.pending;
    final today = attendance.todayRecord;
    final serverIn = attendance.inSince;
    final DateTime? inSince = pending.isEmpty
        ? serverIn
        : (pending.last.kind == 'clock_in' ? pending.last.tappedAt : null);
    final clockedIn = inSince != null;
    final worked = attendance.workedTodayMinutes(DateTime.now());
    final start = today?.expectedStart;
    final end = today?.expectedEnd;
    return CardBox(
      radius: 18,
      shadow: true,
      padding: const EdgeInsets.all(18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(s.todaysShift, style: type.small()),
                    const SizedBox(height: 2),
                    Text(
                      start != null && end != null
                          ? s.shiftTimes(f.time(start), f.time(end))
                          : s.noShiftToday,
                      style: start != null ? type.figure() : type.body(color: Palette.muted),
                    ),
                  ],
                ),
              ),
              Pill(
                clockedIn ? s.inSince(f.time(inSince)) : s.notClockedIn,
                tone: clockedIn ? PillTone.ok : PillTone.neutral,
              ),
            ],
          ),
          const SizedBox(height: 16),
          FilledButton(
            onPressed: punching ? null : () => onPunch(clockedIn ? 'clock_out' : 'clock_in'),
            child: punching
                ? const SizedBox(
                    width: 22,
                    height: 22,
                    child: CircularProgressIndicator(strokeWidth: 2.5, color: Palette.onBand),
                  )
                : Text(clockedIn ? s.clockOut : s.clockIn),
          ),
          const SizedBox(height: 12),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Icon(Icons.schedule, size: 14, color: Palette.muted),
              const SizedBox(width: 6),
              Expanded(child: Text(s.workedSoFar(f.duration(worked)), style: type.tiny())),
            ],
          ),
          if (pending.isNotEmpty) ...[
            const SizedBox(height: 10),
            Row(
              children: [
                const Icon(Icons.cloud_upload_outlined, size: 16, color: Palette.waitInk),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    s.pendingPunches(pending.length),
                    style: type.small(color: Palette.waitInk, weight: FontWeight.w600),
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

class _Tile extends StatelessWidget {
  const _Tile({
    required this.icon,
    required this.title,
    required this.detail,
    this.onTap,
    this.highlight = false,
  });

  final IconData icon;
  final String title;
  final String detail;
  final VoidCallback? onTap;
  final bool highlight;

  @override
  Widget build(BuildContext context) {
    final type = AppScope.of(context).type;
    return CardBox(
      onTap: onTap,
      padding: const EdgeInsets.all(14),
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 72),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(icon, color: Palette.brand, size: 22),
            const SizedBox(height: 6),
            Text(title, style: type.strong()),
            const SizedBox(height: 2),
            Text(
              detail,
              style: highlight ? type.small(color: Palette.waitInk, weight: FontWeight.w600) : type.small(),
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
            ),
          ],
        ),
      ),
    );
  }
}
