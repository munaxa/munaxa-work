import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../api/models.dart';
import '../../api/work_api.dart';
import '../../app/app_state.dart';
import '../../app/location.dart';
import '../../app/punch_sender.dart';
import '../../theme/theme.dart';
import '../widgets/brand.dart';
import '../widgets/clock_map.dart';
import '../widgets/common.dart';
import '../widgets/leave_widgets.dart';
import '../widgets/punch_choices.dart';
import '../widgets/request_timeline.dart';
import '../widgets/waiting_bell.dart';
import 'fix_request_sheet.dart';
import 'missed_punches_screen.dart';
import 'ask_leave_sheet.dart';
import 'announcements_screen.dart';
import 'ask_letter_sheet.dart';
import 'attendance_screen.dart';
import 'my_requests_screen.dart';
import 'team_screen.dart';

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
    this.letters,
    this.announcements = const [],
  });

  final MyAttendance? attendance;
  final ApiResult<Object?>? attendanceProblem;
  final List<LeaveBalance> balances;
  final List<LeaveType> types;
  final List<LeaveRequest> requests;
  final Payslip? latestPayslip;
  final int waitingForMe;

  /// My letters, when my company lets me ask for them (`letter.request-own`).
  final OwnLetters? letters;

  /// Announcements meant for me (owner, 8 Dec 2026); Home shows the newest unopened one.
  final List<Announcement> announcements;

  bool get canAskForLetter => (letters?.linked ?? false) && letters!.types.isNotEmpty;

  static Future<HomeData> load(AppState app) async {
    final api = app.api;
    final attendance = api.get('/me/attendance', MyAttendance.from);
    final balances = api.get('/me/leave/balances', LeaveBalance.list);
    final types = api.get('/me/leave/types', LeaveType.list);
    final requests = api.get('/me/leave/requests', LeaveRequest.list, query: {'size': '20'});
    final payslips = api.get('/me/payroll/payslips', Payslip.list, query: {'size': '1'});
    // My team's waiting list, read as the Team tab reads it: it also sets the Team tab's number,
    // the bell and the app icon (owner, 8 Dec 2026).
    final team = app.canSeeTeam ? TeamData.load(app) : null;
    final letters = app.canAskForLetters
        ? api.get('/me/letters', OwnLetters.from)
        : Future.value(const ApiNotAllowed<OwnLetters>());
    final announcements = loadAnnouncements(app);
    // Read again on every Home refresh: a stand-in HR arranges today shows without signing in again.
    final profile = api.get('/me/leave/profile', MyProfile.from);
    final a = await attendance;
    T? ok<T>(ApiResult<T> r) => r is ApiOk<T> ? r.value : null;
    final slips = ok(await payslips) ?? const [];
    final mine = ok(await announcements) ?? const <Announcement>[];
    final me = ok(await profile);
    if (me != null) app.me = me;
    app.setNotices(
      unreadAnnouncements: mine.where((one) => !one.read).length,
      missedPunches: ok(a)?.unasked.length ?? 0,
    );
    return HomeData(
      attendance: ok(a),
      attendanceProblem: a is ApiOk ? null : a,
      balances: ok(await balances) ?? const [],
      types: ok(await types) ?? const [],
      requests: (ok(await requests) ?? const []).where((request) => !request.ended).toList(),
      latestPayslip: slips.isEmpty ? null : slips.first,
      // The same rule as My team's list: only requests and claims on the line manager's own step.
      waitingForMe: team == null ? 0 : (ok(await team)?.waitingItems(app).length ?? app.waiting.length),
      letters: ok(await letters),
      announcements: mine,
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
  bool _punching = false;
  Timer? _tick;

  /// Where the phone is, read when Home opens (when already allowed) and again at a punch.
  PunchLocation? _here;
  DateTime? _hereAt;
  late final ValueNotifier<int> _freshness;
  LocationAccess? _access;
  String? _place;

  /// A position this recent is sent as it is; an older one is read again at the punch.
  static const _fresh = Duration(minutes: 2);

  @override
  void initState() {
    super.initState();
    final cached = AppScope.read(context).screenCache['home'];
    if (cached is HomeData) _data = cached;
    _freshness = AppScope.read(context).freshness..addListener(_reload);
    _reload();
    _locate(ask: false);
    // The clock and the shift lines move on while the screen is open.
    _tick = Timer.periodic(const Duration(minutes: 1), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _freshness.removeListener(_reload);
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
    if (!offline) setState(() => _data = data);
  }

  /// Reads the phone's position. With [ask], the phone's own prompt appears when the person has
  /// not answered it yet; without, nothing is asked and a refusal stays a refusal.
  Future<PunchLocation?> _locate({required bool ask}) async {
    final phone = AppScope.read(context).location;
    final access = ask ? await phone.request() : await phone.check();
    if (!mounted) return null;
    setState(() => _access = access);
    if (access != LocationAccess.granted) return null;
    final here = await phone.current();
    if (!mounted) return here;
    if (here != null) {
      setState(() {
        _here = here;
        _hereAt = DateTime.now();
      });
    }
    return here;
  }

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final data = _data;
    final page = RefreshIndicator(
      color: Palette.brand,
      onRefresh: () async {
        await Future.wait([_reload(), _locate(ask: false)]);
      },
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.zero,
        children: [
          _Band(app: app, onOpenTeam: () => widget.openTab('team')),
          Transform.translate(
            offset: const Offset(0, -72),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  _ClockCard(
                    data: data,
                    punching: _punching,
                    onPunch: _punch,
                    onRetry: _reload,
                    here: _here,
                    access: _access,
                    place: _place,
                    onPlace: (place) {
                      if (mounted && place != _place) setState(() => _place = place);
                    },
                    onLocationSettings: () async {
                      await app.location.openSettings();
                    },
                  ),
                  // A missed punch the morning after (owner, 9 Dec 2026), until HR fixes it.
                  if (data != null && (data.attendance?.missedPunches.isNotEmpty ?? false))
                    _MissedPunchCard(mine: data.attendance!, onChanged: _reload),
                  // A stand-in is told whom they approve for, and until when (owner, 13 Dec 2026).
                  for (final cover in app.me?.standingInFor ?? const <StandingInFor>[])
                    _StandInCard(cover: cover, onOpen: () => widget.openTab('team')),
                  // Announcements keep their own card (owner, 9 Dec 2026: read ones are never lost).
                  if (data != null) AnnouncementHomeCard(announcements: data.announcements, onChanged: _reload),
                  // Each kind in its own section, cards of one size (owner, 8 Dec 2026: design approved).
                  if (data != null) ...[
                    // No pay card on Home (owner, 13 Dec 2026): pay lives in its own tab.
                    _sectionTitle(app, app.s.myLeaveDays),
                    _leaveCards(app, data),
                    _sectionTitle(app, app.s.quickActions),
                    _tiles(app, data),
                    const SizedBox(height: 14),
                    _requestsCard(app, data),
                  ],
                ],
              ),
            ),
          ),
        ],
      ),
    );
    return page;
  }

  Widget _sectionTitle(AppState app, String title) => Padding(
    padding: const EdgeInsetsDirectional.only(top: 18, bottom: 8, start: 2),
    child: Semantics(header: true, child: Text(title, style: app.type.heading())),
  );

  /// Cards two by two, all the same width and the same height, however long their text.
  /// Two equal columns. The cards of one row share the taller one's height
  /// and never go below [minHeight], so long text or large fonts grow the
  /// row instead of spilling out of it.
  Widget _grid(List<Widget> cards, double minHeight) => Column(
    children: [
      for (var i = 0; i < cards.length; i += 2) ...[
        if (i > 0) const SizedBox(height: 12),
        IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(child: _atLeast(minHeight, cards[i])),
              const SizedBox(width: 12),
              Expanded(child: i + 1 < cards.length ? _atLeast(minHeight, cards[i + 1]) : const SizedBox()),
            ],
          ),
        ),
      ],
    ],
  );

  Widget _atLeast(double height, Widget child) => ConstrainedBox(
    constraints: BoxConstraints(minHeight: height),
    child: child,
  );

  double get _cardHeight => 50 + MediaQuery.textScalerOf(context).scale(60);

  /// One card for each leave balance, two by two.
  Widget _leaveCards(AppState app, HomeData data) {
    final s = app.s;
    final cards = <Widget>[
      for (final balance in currentBalances(data.balances, civilDate(DateTime.now())))
        _StripCard(
          icon: Icons.beach_access_outlined,
          label: leaveTypeName(app, data.types, balance.leaveTypeId),
          value: app.formats.days(balance.availableMinutes),
          detail: s.available,
          onTap: () => widget.openTab('leave'),
        ),
      if (data.balances.isEmpty)
        _StripCard(icon: Icons.beach_access_outlined, label: s.leaveTitle, value: s.noBalances),
    ];
    return _grid(cards, _cardHeight);
  }

  Widget _tiles(AppState app, HomeData data) {
    final s = app.s;
    final week = _weekSummary(app, data.attendance);
    final letters = data.letters;
    final waitingLetters = letters?.requests.where((l) => l.waiting || l.preparing).length ?? 0;
    final tiles = <Widget>[
      OnlineOnly(
        child: _Tile(
          icon: Icons.event_outlined,
          title: s.askForLeave,
          detail: _mainBalance(app, data),
          onTap: () => _ask(data),
        ),
      ),
      _Tile(
        icon: Icons.schedule_outlined,
        title: s.myAttendance,
        detail: week,
        onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const AttendanceScreen())),
      ),
      _Tile(
        icon: Icons.receipt_long_outlined,
        title: s.payslips,
        detail: data.latestPayslip == null
            ? s.noPayslipYet
            : s.latestPayslip(app.formats.month(data.latestPayslip!.periodStart).split(' ').first),
        onTap: () => widget.openTab('pay'),
      ),
      if (data.canAskForLetter)
        OnlineOnly(
          child: _Tile(
            icon: Icons.description_outlined,
            title: s.askForLetter,
            detail: waitingLetters == 0 ? s.lettersHint : s.lettersInProgress(waitingLetters),
            onTap: () => _askLetter(letters!),
          ),
        ),
      _Tile(
        icon: Icons.campaign_outlined,
        title: s.allAnnouncements,
        detail: data.announcements.any((one) => !one.read)
            ? '${s.announcementsNew}: ${data.announcements.where((one) => !one.read).length}'
            : s.announcements,
        onTap: () async {
          await openAnnouncements(context);
          await _reload();
        },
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
    return _grid(tiles, 46 + MediaQuery.textScalerOf(context).scale(72));
  }

  String _mainBalance(AppState app, HomeData data) {
    if (data.balances.isEmpty) return app.s.noBalances;
    final balance = currentBalances(data.balances, civilDate(DateTime.now())).first;
    final type = data.types.where((t) => t.id == balance.leaveTypeId).firstOrNull;
    final hours = app.formats.days(balance.availableMinutes);
    final name = type?.name.inLanguage(app.language);
    return name == null ? app.s.hoursLeft(hours) : '${app.s.hoursLeft(hours)} · $name';
  }

  String _weekSummary(AppState app, MyAttendance? attendance) {
    if (attendance == null || !attendance.linked) return app.s.thisWeek;
    final worked = attendance.days.fold<int>(0, (sum, d) => sum + d.workedMinutes);
    return '${app.s.thisWeek}: ${app.formats.duration(worked)}';
  }

  Widget _requestsCard(AppState app, HomeData data) {
    final s = app.s;
    final recent = RecentRequest.merge(
      app,
      leave: data.requests,
      types: data.types,
      letters: data.letters?.requests ?? const [],
    ).where((r) => r.open).take(4).toList();
    return CardBox(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SideBySide(
            main: Semantics(header: true, child: Text(s.recentRequests, style: app.type.heading())),
            trailing: TextButton(
              onPressed: () =>
                  Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const MyRequestsScreen())),
              child: Text(s.seeAll),
            ),
          ),
          const SizedBox(height: 6),
          if (recent.isEmpty) Text(s.noRequestsYet, style: app.type.small()),
          if (recent.isNotEmpty) RequestTimeline(items: recent),
        ],
      ),
    );
  }

  Future<void> _ask(HomeData data) async {
    final sent = await showAskLeaveSheet(context, types: data.types, balances: data.balances);
    if (sent == true) await _reload();
  }

  Future<void> _askLetter(OwnLetters letters) async {
    final sent = await showAskLetterSheet(context, types: letters.types);
    if (sent == true) await _reload();
  }

  Future<void> _punch(PunchChoice choice) async {
    final app = AppScope.read(context);
    setState(() => _punching = true);
    // Where the phone is goes with the punch when the person allows it. A refusal, a phone with
    // location off or no fix in a few seconds never holds the punch back.
    final hereAt = _hereAt;
    final fresh = _here != null && hereAt != null && DateTime.now().difference(hereAt) < _fresh;
    final location = fresh
        ? _here
        : (_access == LocationAccess.deniedForever || _access == LocationAccess.serviceOff
              ? null
              : await _locate(ask: true));
    if (!mounted) return;
    final s = app.s;
    // Where the company checks the work site, a punch without a location would be refused by the
    // server, so it is not sent and the person is told why.
    if (location == null && (_data?.attendance?.locationRequired ?? false)) {
      setState(() => _punching = false);
      showToast(context, s.locationNeeded);
      return;
    }
    final result = await app.punches.punch(choice.kind, location: location, purpose: choice.purpose);
    if (!mounted) return;
    setState(() => _punching = false);
    switch (result.outcome) {
      case PunchOutcome.recorded:
        HapticFeedback.mediumImpact();
        showToast(context, s.punchRecorded(choice.label(s), app.formats.time(DateTime.now())));
      case PunchOutcome.noConnection:
        showToast(context, s.punchNotRecordedOffline);
      case PunchOutcome.serverError:
        showToast(context, s.punchNotRecordedServer);
      case PunchOutcome.refused:
        showToast(context, s.refusal(result.reason));
    }
    await _reload();
  }
}

class _Band extends StatelessWidget {
  const _Band({required this.app, required this.onOpenTeam});

  final AppState app;
  final VoidCallback onOpenTeam;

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
              const Expanded(child: MunaxaWorkLogo(height: 26)),
              // For everyone (owner, 9 Dec 2026): announcements and missed punches; for a manager
              // what waits for their answer too.
              WaitingBell(onOpenTeam: onOpenTeam),
              const SizedBox(width: 10),
              if (name.isNotEmpty) OwnAvatar(name),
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

class _ClockCard extends StatelessWidget {
  const _ClockCard({
    required this.data,
    required this.punching,
    required this.onPunch,
    required this.onRetry,
    required this.here,
    required this.access,
    required this.place,
    required this.onPlace,
    required this.onLocationSettings,
  });

  final HomeData? data;
  final bool punching;
  final void Function(PunchChoice choice) onPunch;
  final VoidCallback onRetry;
  final PunchLocation? here;
  final LocationAccess? access;
  final String? place;
  final ValueChanged<String?> onPlace;
  final VoidCallback onLocationSettings;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;
    final f = app.formats;
    final attendance = data?.attendance;
    if (data == null) {
      return const Skeleton(blocks: [300]);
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
    final today = attendance.todayRecord;
    // Where the person is now: the last punch the server recorded (no punch waits on the phone).
    // A clock-in forgotten on an earlier day is not where the person is now (owner test, 15 Dec 2026):
    // the next punch is then a clock-in, never a clock-out for that day.
    final last = attendance.lastPunchNow;
    final suggested = suggestedPunch(last?.kind, last?.purpose);
    final worked = attendance.workedTodayMinutes;
    final start = today?.expectedStart;
    final end = today?.expectedEnd;
    return CardBox(
      radius: 18,
      shadow: true,
      padding: EdgeInsets.zero,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _MapStrip(here: here, access: access, place: place, onPlace: onPlace),
          Padding(
            padding: const EdgeInsets.fromLTRB(18, 14, 18, 18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                // The clock centred under the map, without the "In since" pill (owner test, 14 Dec 2026).
                const Center(child: _LiveClock()),
                const SizedBox(height: 2),
                Text(
                  start != null && end != null
                      ? '${s.todaysShift}: ${s.shiftTimes(f.time(start), f.time(end))}'
                      : s.noShiftToday,
                  textAlign: TextAlign.center,
                  style: type.small(),
                ),
                const SizedBox(height: 14),
                PunchPicker(suggested: suggested, punching: punching, onPunch: onPunch),
                const SizedBox(height: 12),
                _Line(icon: Icons.schedule, text: s.workedSoFar(f.duration(worked))),
                const SizedBox(height: 6),
                _locationLine(app),
              ],
            ),
          ),
        ],
      ),
    );
  }

  /// Says plainly what happens with the phone's location, and how to turn it on when it is off.
  Widget _locationLine(AppState app) {
    final s = app.s;
    if (data?.attendance?.workFromHomeToday ?? false) {
      return _Line(icon: Icons.home_work_outlined, text: s.workFromHomeToday);
    }
    final checked = data?.attendance?.locationRequired ?? false;
    final off = access == LocationAccess.serviceOff
        ? (checked ? s.locationNeededServiceOff : s.locationServiceOff)
        : (checked ? s.locationNeededOff : s.locationRefused);
    return switch (access) {
      LocationAccess.granted => _Line(icon: Icons.my_location, text: checked ? s.locationChecked : s.locationSaved),
      LocationAccess.deniedForever || LocationAccess.serviceOff => _Line(
        icon: Icons.location_off_outlined,
        text: off,
        action: access == LocationAccess.deniedForever ? s.openSettings : null,
        onAction: onLocationSettings,
      ),
      _ => _Line(icon: Icons.location_on_outlined, text: s.locationWillAsk),
    };
  }
}

/// A small icon and a short muted sentence, with an optional link after it.
class _Line extends StatelessWidget {
  const _Line({required this.icon, required this.text, this.action, this.onAction});

  final IconData icon;
  final String text;
  final String? action;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    final type = AppScope.of(context).type;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.only(top: 1),
          child: Icon(icon, size: 14, color: Palette.muted),
        ),
        const SizedBox(width: 6),
        Expanded(
          child: Wrap(
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(text, style: type.tiny()),
              if (action != null)
                InkWell(
                  onTap: onAction,
                  child: Padding(
                    padding: const EdgeInsetsDirectional.only(start: 6),
                    child: Text(
                      action!,
                      style: type.tiny(color: Palette.brandText, weight: FontWeight.w600),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ],
    );
  }
}

/// The time now, to the second. Only this text redraws each second, never the map.
class _LiveClock extends StatefulWidget {
  const _LiveClock();

  @override
  State<_LiveClock> createState() => _LiveClockState();
}

class _LiveClockState extends State<_LiveClock> {
  late final Timer _timer;
  DateTime _now = DateTime.now();

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() => _now = DateTime.now());
    });
  }

  @override
  void dispose() {
    _timer.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    return Semantics(
      label: app.s.timeNow(app.formats.time(_now)),
      excludeSemantics: true,
      child: Text(
        app.formats.clock(_now),
        textDirection: TextDirection.ltr,
        style: app.type.figure(size: 30).copyWith(fontFeatures: const [FontFeature.tabularFigures()]),
      ),
    );
  }
}

/// Munaxa's map around the phone, with the place name over it. Without a position, a plain panel
/// that says why.
class _MapStrip extends StatelessWidget {
  const _MapStrip({required this.here, required this.access, required this.place, required this.onPlace});

  final PunchLocation? here;
  final LocationAccess? access;
  final String? place;
  final ValueChanged<String?> onPlace;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;
    final at = here;
    final String label;
    if (at == null) {
      label = access == LocationAccess.granted ? s.findingPlace : s.locationNotShown;
    } else {
      final accuracy = at.accuracyMetres;
      final where = place == null ? s.yourLocation : s.nearPlace(place!);
      label = accuracy == null ? where : '$where · ${s.withinMetres(accuracy)}';
    }
    final builder = app.clockMap ?? liveClockMap;
    return SizedBox(
      height: 132,
      child: Stack(
        fit: StackFit.expand,
        children: [
          if (at != null)
            ExcludeSemantics(child: builder(context, at, app.language, onPlace))
          else
            ColoredBox(
              color: Palette.brandTint,
              child: Center(child: Icon(Icons.map_outlined, size: 40, color: Palette.border)),
            ),
          PositionedDirectional(
            start: 10,
            end: 10,
            bottom: 10,
            child: Align(
              alignment: AlignmentDirectional.centerStart,
              child: Semantics(
                liveRegion: true,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                  decoration: BoxDecoration(
                    color: Palette.card.withValues(alpha: 0.94),
                    borderRadius: BorderRadius.circular(10),
                    boxShadow: [BoxShadow(color: Palette.band.withValues(alpha: 0.12), blurRadius: 8)],
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(at == null ? Icons.location_searching : Icons.place, size: 16, color: Palette.brand),
                      const SizedBox(width: 6),
                      Flexible(
                        child: Text(
                          label,
                          style: type.small(color: Palette.ink, weight: FontWeight.w600),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// A small card in the strip under the clock: my last pay, or one leave balance.
class _StripCard extends StatelessWidget {
  const _StripCard({required this.icon, required this.label, required this.value, this.detail, this.onTap});

  final IconData icon;
  final String label;
  final String value;
  final String? detail;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final type = AppScope.of(context).type;
    return CardBox(
      onTap: onTap,
      padding: const EdgeInsets.fromLTRB(14, 12, 6, 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(icon, size: 18, color: Palette.brand),
              const SizedBox(width: 6),
              Expanded(
                child: Text(label, style: type.small(), maxLines: 1, overflow: TextOverflow.ellipsis),
              ),
            ],
          ),
          const Spacer(),
          Padding(
            padding: const EdgeInsetsDirectional.only(end: 8),
            child: Text(value, style: type.figure(size: 18), maxLines: 1, overflow: TextOverflow.ellipsis),
          ),
          if (detail != null) Text(detail!, style: type.tiny(), maxLines: 1, overflow: TextOverflow.ellipsis),
        ],
      ),
    );
  }
}

class _Tile extends StatelessWidget {
  const _Tile({required this.icon, required this.title, required this.detail, this.onTap, this.highlight = false});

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
    );
  }
}

/// "You missed a punch" on Home, the morning after (owner, 9 Dec 2026), as an alert (owner, 13 Dec
/// 2026: approved design): amber tint, a coloured edge, a warning sign and an "Ask HR to fix"
/// button. Tapping anywhere opens the missed punches list and its request sheet, as before. Once
/// every missed punch is with HR it says so and stops asking.
/// "You are approving for X until 20 Dec": while HR's cover lasts. Opens My team.
class _StandInCard extends StatelessWidget {
  const _StandInCard({required this.cover, required this.onOpen});

  final StandingInFor cover;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final name = cover.approver.name.inLanguage(app.language) ?? cover.approver.number ?? '';
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: InkWell(
        onTap: onOpen,
        borderRadius: BorderRadius.circular(16),
        child: CardBox(
          child: Row(
            children: [
              Icon(Icons.swap_horiz, color: Palette.brandText),
              const SizedBox(width: 12),
              Expanded(
                child: Text(app.s.approvingFor(name, app.formats.shortDay(cover.lastDay)), style: app.type.body()),
              ),
              Icon(app.s.isArabic ? Icons.chevron_left : Icons.chevron_right, color: Palette.muted),
            ],
          ),
        ),
      ),
    );
  }
}

class _MissedPunchCard extends StatelessWidget {
  const _MissedPunchCard({required this.mine, required this.onChanged});

  final MyAttendance mine;
  final Future<void> Function() onChanged;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final sent = mine.allMissedAsked;
    final shown = sent ? mine.missedPunches : mine.unasked;
    Future<void> open() async {
      await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const MissedPunchesScreen()));
      await onChanged();
    }

    // "Ask HR to fix" opens the request on the missed day itself (owner test, 14 Dec 2026). With
    // more than one missed day, or one too old to ask about here, the list lets them pick.
    final askable = [
      for (final one in mine.unasked)
        if (requestableDays(mine.today, mine.requestDays).contains(one.date)) one,
    ];
    Future<void> ask() async {
      if (askable.length != 1 || mine.unasked.length != 1 || mine.requestsLeft <= 0) return open();
      final one = askable.single;
      final sent = await showFixRequestSheet(
        context,
        today: mine.today,
        days: mine.requestDays,
        date: one.date,
        clockOut: one.clockOut,
      );
      if (sent == true) await onChanged();
    }

    final edge = sent ? Palette.neutralInk : Palette.waitInk;
    return Padding(
      padding: const EdgeInsets.only(top: 14),
      child: Material(
        color: sent ? Palette.card : Palette.waitBg,
        borderRadius: BorderRadius.circular(16),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          key: const Key('missed-punch-alert'),
          onTap: open,
          child: Container(
            decoration: BoxDecoration(
              border: BorderDirectional(start: BorderSide(color: edge, width: 5)),
            ),
            padding: const EdgeInsetsDirectional.fromSTEB(14, 14, 14, 14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      width: 40,
                      height: 40,
                      decoration: BoxDecoration(
                        color: sent ? Palette.neutralBg : Palette.waitInk,
                        shape: BoxShape.circle,
                      ),
                      child: Icon(
                        sent ? Icons.mark_email_read_outlined : Icons.priority_high_rounded,
                        color: sent ? Palette.neutralInk : Palette.waitBg,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            sent ? s.missedPunchSent : s.missedPunchTitle,
                            style: app.type.strong(color: sent ? Palette.ink : Palette.waitInk),
                          ),
                          const SizedBox(height: 4),
                          for (final one in shown.take(3))
                            Text(
                              s.missedPunchLine(app.formats.dayLabel(one.date), clockOut: one.clockOut),
                              style: app.type.small(color: Palette.ink),
                            ),
                        ],
                      ),
                    ),
                    if (sent)
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                        decoration: BoxDecoration(color: Palette.waitBg, borderRadius: BorderRadius.circular(20)),
                        child: Text(
                          s.fixRequestState('requested'),
                          style: app.type.tiny(color: Palette.waitInk, weight: FontWeight.w600),
                        ),
                      ),
                  ],
                ),
                if (!sent) ...[
                  const SizedBox(height: 12),
                  OnlineOnly(
                    child: FilledButton(
                      key: const Key('missed-punch-ask'),
                      onPressed: ask,
                      style: FilledButton.styleFrom(
                        backgroundColor: Palette.waitInk,
                        foregroundColor: Palette.waitBg,
                        minimumSize: const Size.fromHeight(44),
                      ),
                      child: Text(s.askHrToFix),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
