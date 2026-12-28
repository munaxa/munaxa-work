import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../l10n/formats.dart';
import '../../api/work_api.dart';
import '../../app/app_state.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';
import '../widgets/time_card.dart';
import '../widgets/leave_widgets.dart';
import 'ask_leave_sheet.dart';
import 'balance_sheet.dart';
import 'claim_detail_sheet.dart';
import 'claim_sheet.dart';
import 'leave_detail_sheet.dart';
import 'request_chooser.dart';

class LeaveData {
  const LeaveData(this.balances, this.types, this.requests, [this.claimTypes = const [], this.claims = const []]);
  final List<LeaveBalance> balances;
  final List<LeaveType> types;
  final List<LeaveRequest> requests;

  /// Overtime and reimbursement (Work ADR-0087): empty where the company has none.
  final List<ClaimType> claimTypes;
  final List<Claim> claims;

  static Future<ApiResult<LeaveData>> load(AppState app) async {
    final balances = app.api.get('/me/leave/balances', LeaveBalance.list);
    final types = app.api.get('/me/leave/types', LeaveType.list);
    final requests = app.api.get('/me/leave/requests', LeaveRequest.list, query: {'size': '50'});
    final claimTypes = app.api.get('/me/leave/claim-types', ClaimType.list);
    final claims = app.api.get('/me/leave/claims', Claim.list);
    final r = await requests;
    if (r is! ApiOk<List<LeaveRequest>>) return failureAs(r);
    final b = await balances;
    final t = await types;
    final ct = await claimTypes;
    final c = await claims;
    return ApiOk(
      LeaveData(
        b is ApiOk<List<LeaveBalance>> ? b.value : const [],
        t is ApiOk<List<LeaveType>> ? t.value : const [],
        // A request or claim the employee cancelled leaves the list (owner ask 7 Dec 2026).
        r.value.where((request) => !request.ended).toList(),
        ct is ApiOk<List<ClaimType>> ? ct.value : const [],
        c is ApiOk<List<Claim>> ? c.value.where((claim) => claim.state != 'withdrawn').toList() : const [],
      ),
    );
  }
}

class LeaveScreen extends StatelessWidget {
  const LeaveScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    return Loader<LeaveData>(
      cacheKey: 'leave',
      load: () => LeaveData.load(app),
      builder: (context, result, reload) {
        final s = app.s;
        return PlainPage(
          title: s.leaveTitle,
          onRefresh: reload,
          hero: result is ApiOk<LeaveData> ? _hero(context, app, result.value, reload) : null,
          children: switch (result) {
            null => [const Skeleton()],
            ApiOk(:final value) => _content(context, app, value, reload),
            _ => [StatusPanel(message: problemText(app, result), onRetry: reload)],
          },
        );
      },
    );
  }

  /// The first balance in big figures and the one "New request" (owner, 13 Dec 2026: leave, hourly
  /// leave, overtime, reimbursement), on the burgundy top (owner, 16 Dec 2026).
  Widget _hero(BuildContext context, AppState app, LeaveData data, Future<void> Function() reload) {
    final first = currentBalances(data.balances, civilDate(DateTime.now())).firstOrNull;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (first != null) ...[
          HeroFigure(
            label: leaveTypeName(app, data.types, first.leaveTypeId),
            value: _hourly(data.types, first.leaveTypeId)
                ? app.formats.hours(first.availableMinutes)
                : app.formats.days(first.availableMinutes),
          ),
          const SizedBox(height: 18),
        ],
        OnlineOnly(
          child: HeroButton(
            label: app.s.newRequest,
            icon: Icons.add_rounded,
            onPressed: () => _newRequest(context, data, reload),
          ),
        ),
      ],
    );
  }

  static bool _hourly(List<LeaveType> types, String id) => types.where((t) => t.id == id).firstOrNull?.unit == 'hours';

  List<Widget> _content(BuildContext context, AppState app, LeaveData data, Future<void> Function() reload) {
    final s = app.s;
    final type = app.type;
    return [
      if (data.balances.isEmpty)
        CardBox(
          child: Text(s.noBalances, style: type.body(color: Palette.muted)),
        )
      else
        LayoutBuilder(
          builder: (context, constraints) {
            final width = (constraints.maxWidth - 12) / 2;
            return Wrap(
              spacing: 12,
              runSpacing: 12,
              children: [
                for (final balance in currentBalances(data.balances, civilDate(DateTime.now())))
                  SizedBox(
                    width: width,
                    child: CardBox(
                      // Tap for the balance in full (owner ask, 6 Dec 2026).
                      onTap: () =>
                          showBalanceSheet(context, balance: balance, types: data.types, requests: data.requests),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(leaveTypeName(app, data.types, balance.leaveTypeId), style: type.small()),
                          const SizedBox(height: 4),
                          Text(
                            _hourly(data.types, balance.leaveTypeId)
                                ? app.formats.hours(balance.availableMinutes)
                                : app.formats.days(balance.availableMinutes),
                            style: type.figure(),
                          ),
                          Row(
                            children: [
                              Expanded(child: Text(s.hoursAvailable('').trim(), style: type.tiny())),
                              Icon(
                                semanticLabel: s.balanceDetails,
                                Directionality.of(context) == TextDirection.rtl
                                    ? Icons.chevron_left
                                    : Icons.chevron_right,
                                size: 16,
                                color: Palette.brand,
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
              ],
            );
          },
        ),
      SectionTitle(s.myRequests),
      if (data.requests.isEmpty)
        CardBox(
          child: Text(s.noLeaveYet, style: type.body(color: Palette.muted)),
        )
      else
        FirstFew(
          key: const Key('my-requests'),
          rows: [
            for (final request in data.requests)
              RequestRow(
                request: request,
                types: data.types,
                manager: app.me?.manager,
                onTap: () => _open(context, app, data, request, reload),
              ),
          ],
        ),
      if (data.requests.isNotEmpty) Note(s.tapToCancel),
      if (data.claimTypes.isNotEmpty) ..._claims(context, app, data, reload),
    ];
  }

  /// The kinds this person can ask for: leave in days or hours when the company has such types,
  /// and each claim kind the company offers.
  static Set<RequestKind> _offered(LeaveData data) => {
    if (data.types.any((t) => t.unit != 'hours') || data.claimTypes.any((t) => t.kind == 'remote_work'))
      RequestKind.leave,
    if (data.types.any((t) => t.unit == 'hours')) RequestKind.hourlyLeave,
    if (data.claimTypes.any((t) => t.kind == 'overtime')) RequestKind.overtime,
    if (data.claimTypes.any((t) => t.kind == 'expense')) RequestKind.reimbursement,
  };

  Future<void> _newRequest(BuildContext context, LeaveData data, Future<void> Function() reload) async {
    Future<void> claim(String kind) async {
      final sent = await showClaimSheet(context, kind: kind, types: data.claimTypes);
      if (sent == true) await reload();
    }

    final kind = await showRequestChooser(context, offered: _offered(data));
    if (kind == null || !context.mounted) return;
    switch (kind) {
      case RequestKind.leave || RequestKind.hourlyLeave:
        final hasHome = data.claimTypes.any((t) => t.kind == 'remote_work');
        final sent = await showAskLeaveSheet(
          context,
          types: data.types,
          balances: data.balances,
          hourly: kind == RequestKind.hourlyLeave,
          onWorkFromHome: kind == RequestKind.leave && hasHome ? () => claim('remote_work') : null,
        );
        if (sent == true) await reload();
      case RequestKind.overtime:
        await claim('overtime');
      case RequestKind.reimbursement:
        await claim('expense');
    }
  }

  /// My overtime, reimbursements and days at home (owner ask, 2 Dec 2026; Work ADR-0087).
  List<Widget> _claims(BuildContext context, AppState app, LeaveData data, Future<void> Function() reload) {
    final s = app.s;
    return [
      SectionTitle(s.myClaims),
      if (data.claims.isEmpty)
        CardBox(
          child: Text(s.noClaimsYet, style: app.type.body(color: Palette.muted)),
        )
      else
        FirstFew(
          key: const Key('my-claims'),
          rows: [
            for (final claim in data.claims)
              ClaimRow(claim: claim, manager: app.me?.manager, onTap: () => _openClaim(context, app, claim, reload)),
          ],
        ),
      if (data.claims.isNotEmpty) Note(s.tapToOpenClaim),
    ];
  }

  /// Who approves it and where each step stands, with "Take it back" while it waits (owner ask,
  /// 5 Dec 2026: a claim opens like a leave request).
  Future<void> _openClaim(BuildContext context, AppState app, Claim claim, Future<void> Function() reload) async {
    final takeBack = await showClaimDetailSheet(context, claim: claim, manager: app.me?.manager);
    if (takeBack == true && context.mounted && claim.canWithdraw) await _withdrawClaim(context, app, claim, reload);
  }

  Future<void> _withdrawClaim(BuildContext context, AppState app, Claim claim, Future<void> Function() reload) async {
    final s = app.s;
    final yes = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(s.withdrawClaimQuestion, style: app.type.heading()),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(s.keepIt)),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            style: TextButton.styleFrom(foregroundColor: Palette.danger),
            child: Text(s.withdrawClaim),
          ),
        ],
      ),
    );
    if (yes != true || !context.mounted) return;
    final result = await app.api.post('/me/leave/claims/${claim.id}/withdrawal', {
      'expectedVersion': claim.version,
    }, (json) => json);
    if (!context.mounted) return;
    showToast(context, result is ApiOk ? s.claimWithdrawn : problemText(app, result));
    await reload();
  }

  /// Who approves it and where each step stands, with a cancel button while it waits.
  Future<void> _open(
    BuildContext context,
    AppState app,
    LeaveData data,
    LeaveRequest request,
    Future<void> Function() reload,
  ) async {
    final cancel = await showLeaveDetailSheet(context, request: request, types: data.types, manager: app.me?.manager);
    if (cancel != true || !context.mounted) return;
    if (request.canWithdraw) {
      await _withdraw(context, app, request, reload);
    } else if (request.canCancelApproved(Formats.civil(DateTime.now()))) {
      await _cancelApproved(context, app, request, reload);
    }
  }

  /// Approved leave, cancelled because the employee came to work: the days go back to the balance.
  Future<void> _cancelApproved(
    BuildContext context,
    AppState app,
    LeaveRequest request,
    Future<void> Function() reload,
  ) async {
    final s = app.s;
    final yes = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(s.cameToWorkQuestion, style: app.type.heading()),
        content: Text(s.cameToWorkHelp, style: app.type.body()),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(s.keepIt)),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            style: TextButton.styleFrom(foregroundColor: Palette.danger),
            child: Text(s.cameToWorkCancel),
          ),
        ],
      ),
    );
    if (yes != true || !context.mounted) return;
    final result = await app.api.post('/me/leave/requests/${request.id}/cancellation', {
      'expectedVersion': request.version,
    }, (json) => json);
    if (!context.mounted) return;
    showToast(context, result is ApiOk ? s.leaveCancelledDaysBack : problemText(app, result));
    await reload();
  }

  Future<void> _withdraw(
    BuildContext context,
    AppState app,
    LeaveRequest request,
    Future<void> Function() reload,
  ) async {
    final s = app.s;
    final yes = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(s.cancelRequestQuestion, style: app.type.heading()),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(s.keepIt)),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            style: TextButton.styleFrom(foregroundColor: Palette.danger),
            child: Text(s.cancelRequest),
          ),
        ],
      ),
    );
    if (yes != true || !context.mounted) return;
    final result = await app.api.post('/me/leave/requests/${request.id}/withdrawal', {
      'expectedVersion': request.version,
    }, (json) => json);
    if (!context.mounted) return;
    showToast(context, result is ApiOk ? s.requestCancelled : problemText(app, result));
    await reload();
  }
}

/// The newest four rows of a list, with "Show more" under them for the rest and "Show less" to fold
/// them away again (owner, 16 Dec 2026: "my requests and my overtime should show last 4 transactions
/// and the user can show more if he wants").
class FirstFew extends StatefulWidget {
  const FirstFew({super.key, required this.rows, this.few = 4});

  final List<Widget> rows;
  final int few;

  @override
  State<FirstFew> createState() => _FirstFewState();
}

class _FirstFewState extends State<FirstFew> {
  bool _all = false;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final rest = widget.rows.length - widget.few;
    final shown = _all || rest <= 0 ? widget.rows : widget.rows.take(widget.few).toList();
    return CardBox(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final (i, row) in shown.indexed) ...[
            if (i > 0) Divider(height: 12, color: Palette.hairline),
            row,
          ],
          if (rest > 0) ...[
            Divider(height: 12, color: Palette.hairline),
            TextButton.icon(
              key: const Key('show-more'),
              onPressed: () => setState(() => _all = !_all),
              icon: Icon(_all ? Icons.expand_less : Icons.expand_more, color: Palette.brandText),
              label: Text(_all ? s.showLess : s.showMore(rest), style: app.type.strong(color: Palette.brandText)),
            ),
          ],
        ],
      ),
    );
  }
}
