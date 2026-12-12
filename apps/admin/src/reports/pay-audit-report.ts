import type {
  CompensationAdjustmentView,
  CompensationApprovalChainView,
} from '@work/compensation/contracts';
import type {
  PayrollApprovalChainView,
  PayrollPeriodView,
  PayrollRunView,
} from '@work/payroll/contracts';

import { actorJobs } from '../shell/actors';
import type { JobPerson } from '../shell/choices';
import type { Translate } from '../shell/locale';
import {
  civil,
  codeLabel,
  headingOf,
  personCells,
  personColumns,
  reportTitle,
  sheetTitle,
  subTitle,
} from './cells';
import type { ReportRequest } from './request';
import { apiOutcome } from '../shell/api-request';
import { allPages, employmentInScope, inBatches, workforceFor } from './sources';
import type { CellValue, Column, Sheet } from './xlsx';
import { providentChanges, providentColumns, providentRow } from './provident-audit';

/**
 * The pay audit trail (payroll item B9, 8 Dec 2026): who changed which pay and who decided it, and
 * who calculated, approved and finalized each payroll run. What auditors and the Social Security
 * inspector ask for. Each part is read through its own permission; a part the reader may not read
 * is an empty sheet with a note, never a guess. People are named; an actor the reader cannot name
 * stays as recorded.
 */

type Names = ReadonlyMap<string, JobPerson>;

export const nameOf = (names: Names, actor: string | undefined): string | undefined => {
  if (actor === undefined) return undefined;
  const job = names.get(actor);
  if (job === undefined) return actor;
  const name = job.name ?? job.number;
  return job.number === '' || job.name === undefined ? name : `${name} (${job.number})`;
};

interface Step {
  readonly decision: string;
  readonly decidedBy: string;
  readonly decidedAt: Date | string;
}

/**
 * An approval chain, read for one row (review L-2): `undefined` when there is none to read (404),
 * `'failed'` when it could not be read. A failed read must never look like "nobody decided".
 */
type Chain<TChain> = TChain | undefined | 'failed';

const chainAt = async <TChain>(path: string): Promise<Chain<TChain>> => {
  const answer = await apiOutcome<TChain>(path);
  if (answer.kind === 'ok') return answer.value;
  return answer.kind === 'missing' ? undefined : 'failed';
};

const readChain = <TChain>(chain: Chain<TChain>): TChain | undefined =>
  chain === 'failed' ? undefined : chain;

const decisionsText = (
  t: Translate,
  names: Names,
  chain: Chain<{ readonly steps: readonly Step[] }>,
): string =>
  chain === 'failed' ? t('admin.reports.cell.notRead') : stepsText(t, names, chain?.steps);

const stepsText = (t: Translate, names: Names, steps: readonly Step[] | undefined): string =>
  (steps ?? [])
    .map(
      (step) =>
        `${codeLabel(t, 'decision', step.decision) ?? step.decision}: ${nameOf(names, step.decidedBy) ?? ''} ${civil(step.decidedAt) ?? ''}`,
    )
    .join('; ');

// Pay changes -----------------------------------------------------------------------------------

const changeColumns = (t: Translate): Column[] => [
  ...personColumns(t),
  { header: t('admin.reports.column.changeType'), width: 18 },
  { header: t('admin.reports.column.effectiveFrom'), kind: 'date' },
  { header: t('admin.reports.column.reason'), width: 20 },
  { header: t('admin.reports.column.requestedBy'), width: 28 },
  { header: t('admin.reports.column.recordedOn'), kind: 'date' },
  { header: t('admin.reports.column.approval'), width: 14 },
  { header: t('admin.reports.column.decisions'), width: 48 },
];

const chainOf = (a: CompensationAdjustmentView): Promise<Chain<CompensationApprovalChainView>> =>
  chainAt<CompensationApprovalChainView>(
    `/compensation/approvals/adjustment/${encodeURIComponent(a.adjustmentId)}`,
  );

// Payroll runs ----------------------------------------------------------------------------------

const runColumns = (t: Translate): Column[] => [
  { header: t('admin.reports.column.month'), width: 12 },
  { header: t('admin.reports.column.from'), kind: 'date' },
  { header: t('admin.reports.column.to'), kind: 'date' },
  { header: t('admin.reports.column.kind'), width: 14 },
  { header: t('admin.reports.column.status'), width: 14 },
  { header: t('admin.reports.column.headcount'), kind: 'integer' },
  { header: t('admin.reports.column.calculatedBy'), width: 28 },
  { header: t('admin.reports.column.calculatedOn'), kind: 'date' },
  { header: t('admin.reports.column.decisions'), width: 48 },
  { header: t('admin.reports.column.finalizedBy'), width: 28 },
  { header: t('admin.reports.column.finalizedOn'), kind: 'date' },
];

interface RunInRange {
  readonly run: PayrollRunView;
  readonly period: PayrollPeriodView;
}

const runsInRange = (
  request: ReportRequest,
  runs: readonly PayrollRunView[],
  periods: readonly PayrollPeriodView[],
): RunInRange[] => {
  const byId = new Map(periods.map((p) => [p.payrollPeriodId, p]));
  return runs
    .flatMap((run) => {
      const period = byId.get(run.payrollPeriodId);
      const end = period?.periodEnd.slice(0, 10);
      return period === undefined || end === undefined || end < request.from || end > request.to
        ? []
        : [{ run, period }];
    })
    .sort(
      (a, b) =>
        a.period.periodEnd.localeCompare(b.period.periodEnd) ||
        a.run.runSequence - b.run.runSequence,
    );
};

const runRow = (
  t: Translate,
  names: Names,
  { run, period }: RunInRange,
  chain: Chain<PayrollApprovalChainView>,
): CellValue[] => [
  period.code,
  civil(period.periodStart),
  civil(period.periodEnd),
  codeLabel(t, 'runKind', run.runKind) ?? run.runKind,
  codeLabel(t, 'runStatus', run.status) ?? run.status,
  run.resultCount,
  nameOf(names, run.calculatedBy),
  civil(run.calculatedAt),
  decisionsText(t, names, chain),
  nameOf(names, run.finalizedBy),
  civil(run.finalizedAt),
];

// The report ------------------------------------------------------------------------------------

const loadParts = async (request: ReportRequest) => {
  const [workforce, adjustments, runs, periods] = await Promise.all([
    workforceFor(request, request.to),
    // Pay changes need the compensation read; without it that sheet is empty, with a note.
    allPages<CompensationAdjustmentView>('/compensation/adjustments', {
      size: 100,
      required: false,
    }),
    allPages<PayrollRunView>('/payroll/runs', { size: 100 }),
    allPages<PayrollPeriodView>('/payroll/periods', { size: 200 }),
  ]);
  const changes = (adjustments?.items ?? [])
    .filter((a) => {
      const on = civil(a.recordedAt) ?? '';
      return on >= request.from && on <= request.to && employmentInScope(workforce, a.employmentId);
    })
    .sort((a, b) => String(a.recordedAt).localeCompare(String(b.recordedAt)));
  const chosen = runsInRange(request, runs?.items ?? [], periods?.items ?? []);
  const [changeChains, runChains] = await Promise.all([
    inBatches(changes, 4, chainOf),
    inBatches(chosen, 4, (c) =>
      chainAt<PayrollApprovalChainView>(
        `/payroll/runs/${encodeURIComponent(c.run.payrollRunId)}/approval-chain`,
      ),
    ),
  ]);
  const provident = await providentChanges(request, workforce);
  const cut = [workforce, adjustments, runs, periods].some((read) => read?.cut === true);
  const unread = [...changeChains, ...runChains].some((chain) => chain === 'failed');
  return {
    unread,
    workforce,
    changes,
    changeChains,
    chosen,
    runChains,
    cut,
    provident,
    readable: { adjustments, runs },
  };
};

type Parts = Awaited<ReturnType<typeof loadParts>>;

/** Everybody the report names: who asked, decided, calculated, finalized or recorded. */
const namesFor = async (parts: Parts, language: ReportRequest['language']): Promise<Names> => {
  const jobs = new Map(
    parts.workforce.all.map((e) => [
      e.employmentId,
      {
        employmentId: e.employmentId,
        number: e.number,
        ended: false,
        ...(e.name === undefined ? {} : { name: e.name }),
      },
    ]),
  );
  return actorJobs(
    [
      ...parts.changes.map((a) => a.requestedBy),
      ...parts.changeChains.flatMap((c) => readChain(c)?.steps.map((s) => s.decidedBy) ?? []),
      ...parts.chosen.flatMap((c) => [c.run.calculatedBy, c.run.finalizedBy]),
      ...parts.runChains.flatMap((c) => readChain(c)?.steps.map((s) => s.decidedBy) ?? []),
      ...(parts.provident ?? []).map((change) => change.recordedBy),
    ],
    jobs,
    language,
  );
};

export const payAudit = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t, language } = request;
  const parts = await loadParts(request);
  const names = await namesFor(parts, language);
  const notes = (part: unknown): string[] => [
    ...(part === undefined ? [t('admin.reports.heading.notReadable')] : []),
    ...(parts.cut ? [t('admin.reports.heading.cut')] : []),
    ...(parts.unread ? [t('admin.reports.heading.someNotRead')] : []),
  ];
  return [
    {
      name: sheetTitle(t, 'salaryChanges'),
      heading: headingOf(request, subTitle(t, 'pay-audit', 'salaryChanges'), {
        workforce: parts.workforce,
        notes: notes(parts.readable.adjustments),
      }),
      columns: changeColumns(t),
      rows: parts.changes.map((a, i) => [
        ...personCells(parts.workforce.byEmployment.get(a.employmentId), a.employmentId),
        codeLabel(t, 'adjustment', a.adjustmentType),
        a.effectiveFrom,
        codeLabel(t, 'reason', a.reasonCode),
        nameOf(names, a.requestedBy),
        civil(a.recordedAt),
        codeLabel(t, 'approvalState', a.approvalState),
        decisionsText(t, names, parts.changeChains[i]),
      ]),
    },
    {
      name: sheetTitle(t, 'payroll'),
      heading: headingOf(request, `${reportTitle(t, 'pay-audit')} · ${sheetTitle(t, 'payroll')}`, {
        notes: notes(parts.readable.runs),
      }),
      columns: runColumns(t),
      rows: parts.chosen.map((c, i) => runRow(t, names, c, parts.runChains[i])),
    },
    {
      name: sheetTitle(t, 'providentFund'),
      heading: headingOf(request, subTitle(t, 'pay-audit', 'providentFund'), {
        workforce: parts.workforce,
        notes: notes(parts.provident),
      }),
      columns: providentColumns(t),
      rows: (parts.provident ?? []).map((change) =>
        providentRow(parts.workforce, change, nameOf(names, change.recordedBy)),
      ),
    },
  ];
};
