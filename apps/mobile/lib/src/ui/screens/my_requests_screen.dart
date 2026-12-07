import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../api/work_api.dart';
import '../widgets/common.dart';
import '../widgets/request_timeline.dart';

class _AllRequests {
  const _AllRequests({required this.leave, required this.types, required this.letters});

  final List<LeaveRequest> leave;
  final List<LeaveType> types;
  final List<LetterRequest> letters;
}

/// Everything I have asked for, leave and letters together, newest first, with where each stands.
class MyRequestsScreen extends StatelessWidget {
  const MyRequestsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    return Loader<_AllRequests>(
      load: () async {
        final api = app.api;
        final leave = api.get('/me/leave/requests', LeaveRequest.list, query: {'size': '50'});
        final types = api.get('/me/leave/types', LeaveType.list);
        final letters = app.canAskForLetters
            ? api.get('/me/letters', OwnLetters.from)
            : Future.value(const ApiOk(OwnLetters(linked: false)));
        final l = await leave;
        if (l is! ApiOk<List<LeaveRequest>>) return failureAs(l);
        final t = await types;
        final r = await letters;
        return ApiOk(
          _AllRequests(
            // A cancelled request leaves the list (owner ask 7 Dec 2026).
            leave: l.value.where((request) => !request.ended).toList(),
            types: t is ApiOk<List<LeaveType>> ? t.value : const [],
            letters: r is ApiOk<OwnLetters> ? r.value.requests : const [],
          ),
        );
      },
      builder: (context, result, reload) {
        final items = result is ApiOk<_AllRequests>
            ? RecentRequest.merge(
                app,
                leave: result.value.leave,
                types: result.value.types,
                letters: result.value.letters,
              )
            : const <RecentRequest>[];
        return SubPage(
          title: s.myRequests,
          onRefresh: reload,
          children: [
            switch (result) {
              null => const Skeleton(),
              ApiOk() when items.isEmpty => StatusPanel(message: s.noRequestsYet, icon: Icons.inbox_outlined),
              ApiOk() => CardBox(child: RequestTimeline(items: items)),
              _ => StatusPanel(message: problemText(app, result), onRetry: reload),
            },
          ],
        );
      },
    );
  }
}
