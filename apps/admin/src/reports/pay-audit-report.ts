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
import { allPages, employmentInScope, inBatches, may, workforceFor } from './sources';
import type { CellValue, Column, Sheet } from './xlsx';

/**
 * The pay audit trail (payroll item B9, 8 Dec 2026): who changed which pay and who decided it, and
 * who calculated, approved and finalized each payroll run. What auditors and the Social Security
 * inspector ask for. Each part is read through its own permission; a part the reader may not read
 * is an empty sheet with a note, never a guess. People are named; an actor the reader cannot name
 * stays as recorded.
 */

type Names = ReadonlyMap<string, JobPerson>;

const nameOf = (names: Names, actor: string | undefined): string | undefined => {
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

const chainOf = (
  a: CompensationAdjustmentView,
): Promise<CompensationApprovalChainView | undefined> =>
  may<CompensationApprovalChainView>(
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
  chain: PayrollApprovalChainView | undefined,
): CellValue[] => [
  period.code,
  civil(period.periodStart),
  civil(period.periodEnd),
  codeLabel(t, 'runKind', run.runKind) ?? run.runKind,
  codeLabel(t, 'runStatus', run.status) ?? run.status,
  run.resultCount,
  nameOf(names, run.calculatedBy),
  civil(run.calculatedAt),
  stepsText(t, names, chain?.steps),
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
      may<PayrollApprovalChainView>(
        `/payroll/runs/${encodeURIComponent(c.run.payrollRunId)}/approval-chain`,
      ),
    ),
  ]);
  const cut = [workforce, adjustments, runs, periods].some((read) => read?.cut === true);
  return {
    workforce,
    changes,
    changeChains,
    chosen,
    runChains,
    cut,
    readable: { adjustments, runs },
  };
};

export const payAudit = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t, language } = request;
  const parts = await loadParts(request);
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
  const names = await actorJobs(
    [
      ...parts.changes.map((a) => a.requestedBy),
      ...parts.changeChains.flatMap((c) => c?.steps.map((s) => s.decidedBy) ?? []),
      ...parts.chosen.flatMap((c) => [c.run.calculatedBy, c.run.finalizedBy]),
      ...parts.runChains.flatMap((c) => c?.steps.map((s) => s.decidedBy) ?? []),
    ],
    jobs,
    language,
  );
  const notes = (part: unknown): string[] => [
    ...(part === undefined ? [t('admin.reports.heading.notReadable')] : []),
    ...(parts.cut ? [t('admin.reports.heading.cut')] : []),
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
        stepsText(t, names, parts.changeChains[i]?.steps),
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
  ];
};
