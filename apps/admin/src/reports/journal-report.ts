import type {
  AccountingLineView,
  PayrollPeriodView,
  PayrollRunView,
} from '@work/payroll/contracts';

import {
  codeLabel,
  fromMinor,
  headingOf,
  reportTitle,
  sheetTitle,
  shortDate,
  subTitle,
  sumMinor,
} from './cells';
import type { ReportRequest } from './request';
import { allPages, loadWorkforce, must, type Workforce } from './sources';
import type { CellValue, Column, Sheet } from './xlsx';

/**
 * The payroll journal of one pay run, ready for the accounting system (owner pick, 8 Dec 2026).
 *
 * Two sheets. **Journal**: every line a finalized run booked, one per employee, account and cost
 * centre, with the debit or the credit. **By account**: the same lines added up per account and
 * purpose, which is the entry most accountants post for the month. Debits equal credits on both;
 * the run's own invariant guarantees it and the totals row shows it.
 *
 * The API refuses the lines without `payroll.accounting`, and the salary rule takes that from
 * anybody without the salary viewer role, so the file never holds more than its reader may see.
 */

interface JournalFacts {
  readonly run: PayrollRunView;
  readonly period?: PayrollPeriodView;
  readonly lines: readonly AccountingLineView[];
  readonly workforce: Workforce;
  readonly cut: boolean;
}

const loadJournal = async (request: ReportRequest): Promise<JournalFacts> => {
  const runId = encodeURIComponent(request.runId ?? '');
  const run = await must<PayrollRunView>(`/payroll/runs/${runId}`);
  const [periods, lines, workforce] = await Promise.all([
    allPages<PayrollPeriodView>('/payroll/periods', { size: 200, required: false }),
    allPages<AccountingLineView>(`/payroll/runs/${runId}/accounting-output`, { size: 200 }),
    loadWorkforce(request.language),
  ]);
  const period = periods?.items.find((p) => p.payrollPeriodId === run.payrollPeriodId);
  return {
    run,
    ...(period === undefined ? {} : { period }),
    lines: lines?.items ?? [],
    workforce,
    cut: (lines?.cut ?? false) || workforce.cut,
  };
};

/** The department a unit is, by the names the workforce read gave it. */
const departmentsOf = (workforce: Workforce): ReadonlyMap<string, string> =>
  new Map(
    workforce.all.flatMap((employee) =>
      employee.unitId === undefined || employee.department === undefined
        ? []
        : [[employee.unitId, employee.department] as const],
    ),
  );

const purposeOf = (request: ReportRequest, line: AccountingLineView): string =>
  line.purpose === undefined
    ? ''
    : (codeLabel(request.t, 'journalPurpose', line.purpose) ?? line.purpose);

const exponentOf = (facts: JournalFacts): number => facts.lines[0]?.amount.currencyExponent ?? 3;

const heading = (request: ReportRequest, facts: JournalFacts, title: string): string[] => {
  const { t } = request;
  const period = facts.period;
  const span = [
    `${t('admin.reports.heading.payRun')} ${String(facts.run.runSequence)}`,
    period === undefined
      ? ''
      : `${period.code} · ${shortDate(period.periodStart)} – ${shortDate(period.periodEnd)}`,
  ]
    .filter((part) => part !== '')
    .join(' · ');
  return headingOf(request, title, {
    period: span,
    notes: [
      ...(facts.run.status === 'finalized' ? [] : [t('admin.reports.heading.journalNotFinal')]),
      ...(facts.cut ? [t('admin.reports.heading.cut')] : []),
      t('admin.reports.heading.journalNote'),
    ],
  });
};

const money = (header: string, exponent: number): Column => ({
  header,
  kind: 'money',
  decimals: exponent,
  width: 15,
});

const journalRow = (
  request: ReportRequest,
  facts: JournalFacts,
  departments: ReadonlyMap<string, string>,
  line: AccountingLineView,
): CellValue[] => {
  const employee = facts.workforce.byEmployment.get(line.employmentId);
  const exponent = line.amount.currencyExponent;
  return [
    facts.period?.paymentDate,
    line.journalReference,
    line.accountReference,
    purposeOf(request, line),
    line.unitId === undefined ? '' : (departments.get(line.unitId) ?? ''),
    employee?.number ?? line.employmentId,
    employee?.name ?? '',
    line.amount.currencyCode,
    line.direction === 'debit' ? fromMinor(line.amount.amountMinor, exponent) : undefined,
    line.direction === 'credit' ? fromMinor(line.amount.amountMinor, exponent) : undefined,
  ];
};

interface AccountTotal {
  readonly account: string;
  readonly purpose: string;
  readonly debit: bigint;
  readonly credit: bigint;
}

/** Lines added up per account and purpose, in the order they first appear. */
export const totalsByAccount = (
  request: ReportRequest,
  lines: readonly AccountingLineView[],
): AccountTotal[] => {
  const totals = new Map<string, AccountTotal>();
  for (const line of lines) {
    const purpose = purposeOf(request, line);
    const key = `${line.accountReference}\u0000${purpose}`;
    const seen = totals.get(key) ?? {
      account: line.accountReference,
      purpose,
      debit: 0n,
      credit: 0n,
    };
    const amount = BigInt(line.amount.amountMinor);
    totals.set(key, {
      ...seen,
      debit: seen.debit + (line.direction === 'debit' ? amount : 0n),
      credit: seen.credit + (line.direction === 'credit' ? amount : 0n),
    });
  }
  return [...totals.values()];
};

const sideTotal = (lines: readonly AccountingLineView[], direction: string): string =>
  sumMinor(
    lines.filter((l) => l.direction === direction).map((l) => l.amount.amountMinor),
  ).toString();

export const payrollJournal = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t } = request;
  const facts = await loadJournal(request);
  const exponent = exponentOf(facts);
  const departments = departmentsOf(facts.workforce);
  const debit = t('admin.reports.column.debit');
  const credit = t('admin.reports.column.credit');
  const totalRow = [
    t('admin.reports.column.total'),
    '',
    fromMinor(sideTotal(facts.lines, 'debit'), exponent),
    fromMinor(sideTotal(facts.lines, 'credit'), exponent),
  ];
  return [
    {
      name: sheetTitle(t, 'journal'),
      heading: heading(request, facts, reportTitle(t, 'payroll-journal')),
      columns: [
        { header: t('admin.reports.column.date'), kind: 'date' },
        { header: t('admin.reports.column.journalReference'), width: 30 },
        { header: t('admin.reports.column.account'), width: 16 },
        { header: t('admin.reports.column.purpose'), width: 30 },
        { header: t('admin.reports.column.department'), width: 22 },
        { header: t('admin.reports.column.number'), width: 18 },
        { header: t('admin.reports.column.name'), width: 28 },
        { header: t('admin.reports.column.currency'), width: 9 },
        money(debit, exponent),
        money(credit, exponent),
      ],
      rows: facts.lines.map((line) => journalRow(request, facts, departments, line)),
    },
    {
      name: sheetTitle(t, 'byAccount'),
      heading: heading(request, facts, subTitle(t, 'payroll-journal', 'byAccount')),
      columns: [
        { header: t('admin.reports.column.account'), width: 16 },
        { header: t('admin.reports.column.purpose'), width: 30 },
        money(debit, exponent),
        money(credit, exponent),
      ],
      rows: [
        ...totalsByAccount(request, facts.lines).map((total) => [
          total.account,
          total.purpose,
          total.debit > 0n ? fromMinor(total.debit.toString(), exponent) : undefined,
          total.credit > 0n ? fromMinor(total.credit.toString(), exponent) : undefined,
        ]),
        totalRow,
      ],
    },
  ];
};
