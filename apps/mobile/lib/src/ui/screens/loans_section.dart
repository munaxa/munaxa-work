import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../api/work_api.dart';
import '../../app/app_state.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';

/// The reader's loans and salary advances under their payslips: what they owe, what payroll has
/// taken and the months still to come (owner, 8 Dec 2026). Shows nothing when there are none or
/// the role is not offered them.
class LoansSection extends StatelessWidget {
  const LoansSection({super.key});

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    return Loader<List<OwnLoan>>(
      load: () => app.api.get('/me/loans', OwnLoan.list),
      builder: (context, result, reload) => switch (result) {
        ApiOk(:final value) when value.isNotEmpty => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            SectionTitle(app.s.loansTitle),
            for (final loan in value) ...[_LoanCard(loan: loan), const SizedBox(height: 10)],
          ],
        ),
        _ => const SizedBox.shrink(),
      },
    );
  }
}

class _LoanCard extends StatelessWidget {
  const _LoanCard({required this.loan});

  final OwnLoan loan;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final f = app.formats;
    final type = app.type;
    String money(Money value) => f.money(value.amount, value.currency);
    return CardBox(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            spacing: 12,
            children: [
              Text(s.loanKind(loan.kind), style: type.strong()),
              Text(s.loanState(loan.state), style: type.small()),
            ],
          ),
          const SizedBox(height: 6),
          Text(s.loanTerms(money(loan.amount), loan.instalmentCount, money(loan.instalment)), style: type.body()),
          const SizedBox(height: 6),
          ...(loan.repaymentsKnown ? _schedule(app, money) : [Text(s.loanUnknown, style: type.small())]),
        ],
      ),
    );
  }

  List<Widget> _schedule(AppState app, String Function(Money) money) {
    final s = app.s;
    final type = app.type;
    return [
      Text('${s.loanRepaid}: ${money(loan.repaid!)}', style: type.body()),
      Text('${s.loanRemaining}: ${money(loan.remaining!)}', style: type.strong()),
      const SizedBox(height: 8),
      for (final month in loan.months)
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 2),
          child: Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 8,
            children: [
              Text(app.formats.month('${month.period}-01'), style: type.body()),
              Wrap(
                spacing: 8,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  Text(
                    money(month.amount),
                    style: type.body(color: month.taken ? Palette.muted : Palette.ink),
                    textDirection: TextDirection.ltr,
                  ),
                  Text(month.taken ? s.loanTaken : s.loanDue, style: type.small()),
                ],
              ),
            ],
          ),
        ),
    ];
  }
}
