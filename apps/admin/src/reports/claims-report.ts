import type { ClaimView } from '../leave/claim-values';
import type { Translate } from '../shell/locale';
import {
  civil,
  codeLabel,
  headingOf,
  hours,
  personCells,
  personColumns,
  reportTitle,
  sheetTitle,
  subTitle,
} from './cells';
import type { ReportRequest } from './request';
import { employmentInScope, must, nameIn, workforceFor, type Workforce } from './sources';
import type { CellValue, Column, Sheet } from './xlsx';

/**
 * Report 11: overtime and reimbursement claims in a period, one row a claim, and approved totals
 * by claim type. Money is summed per currency and never converted.
 */

// 11. Overtime and reimbursement claims ------------------------------------------------------------

const claimColumns = (t: Translate): Column[] => [
  { header: t('admin.reports.column.date'), kind: 'date' },
  ...personColumns(t),
  { header: t('admin.reports.column.claimType'), width: 22 },
  { header: t('admin.reports.column.kind'), width: 16 },
  { header: t('admin.reports.column.start'), width: 8 },
  { header: t('admin.reports.column.end'), width: 8 },
  { header: t('admin.reports.column.hours'), kind: 'decimal' },
  { header: t('admin.reports.column.amount'), kind: 'decimal' },
  { header: t('admin.reports.column.currency'), width: 9 },
  { header: t('admin.reports.column.project'), width: 18 },
  { header: t('admin.reports.column.status'), width: 14 },
  { header: t('admin.reports.column.waitingFor'), width: 16 },
  { header: t('admin.reports.column.requestedOn'), kind: 'date' },
];

const claimTypeName = (request: ReportRequest, claim: ClaimView): string =>
  nameIn(claim.typeName, request.language) ?? claim.claimTypeId;

const claimRow = (request: ReportRequest, workforce: Workforce, c: ClaimView): CellValue[] => {
  const { t } = request;
  return [
    c.workDate,
    ...personCells(workforce.byEmployment.get(c.employmentId), c.employmentId),
    claimTypeName(request, c),
    codeLabel(t, 'claimKind', c.kind),
    c.startTime,
    c.endTime,
    hours(c.minutes),
    c.amount,
    c.currency,
    c.project,
    codeLabel(t, 'claimState', c.state),
    codeLabel(t, 'step', c.awaiting),
    civil(c.requestedAt),
  ];
};

interface ClaimTotal {
  readonly kind: string;
  readonly count: number;
  readonly minutes: number;
  readonly amounts: ReadonlyMap<string, number>;
  readonly waiting: number;
}

const addClaim = (held: ClaimTotal, c: ClaimView): ClaimTotal => {
  const waiting = held.waiting + (c.state === 'pending_approval' ? 1 : 0);
  if (c.state !== 'approved') return { ...held, waiting };
  const amounts = new Map(held.amounts);
  if (c.amount !== undefined) {
    const currency = c.currency ?? '';
    amounts.set(currency, (amounts.get(currency) ?? 0) + Number(c.amount));
  }
  return {
    ...held,
    waiting,
    count: held.count + 1,
    minutes: held.minutes + (c.minutes ?? 0),
    amounts,
  };
};

const claimTotals = (
  request: ReportRequest,
  claims: readonly ClaimView[],
): Map<string, ClaimTotal> => {
  const totals = new Map<string, ClaimTotal>();
  for (const c of claims) {
    const label = claimTypeName(request, c);
    const held = totals.get(label) ?? {
      kind: c.kind,
      count: 0,
      minutes: 0,
      amounts: new Map<string, number>(),
      waiting: 0,
    };
    totals.set(label, addClaim(held, c));
  }
  return totals;
};

const amountsText = (amounts: ReadonlyMap<string, number>): string =>
  [...amounts.entries()]
    .map(([currency, sum]) => `${sum.toFixed(3).replace(/\.?0+$/u, '')} ${currency}`.trim())
    .join(', ');

const claimTotalsSheet = (
  request: ReportRequest,
  workforce: Workforce,
  claims: readonly ClaimView[],
): Sheet => {
  const { t } = request;
  return {
    name: sheetTitle(t, 'byType'),
    heading: headingOf(request, subTitle(t, 'claims', 'byType'), {
      workforce,
      notes: [t('admin.reports.heading.approvedOnly')],
    }),
    columns: [
      { header: t('admin.reports.column.claimType'), width: 24 },
      { header: t('admin.reports.column.kind'), width: 16 },
      { header: t('admin.reports.column.approvedRequests'), kind: 'integer' },
      { header: t('admin.reports.column.hours'), kind: 'decimal' },
      { header: t('admin.reports.column.amount'), width: 22 },
      { header: t('admin.reports.column.stillWaiting'), kind: 'integer' },
    ],
    rows: [...claimTotals(request, claims).entries()].map(([label, total]) => [
      label,
      codeLabel(t, 'claimKind', total.kind),
      total.count,
      hours(total.minutes),
      amountsText(total.amounts),
      total.waiting,
    ]),
  };
};

export const claims = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t } = request;
  const [workforce, all] = await Promise.all([
    workforceFor(request, request.to),
    must<readonly ClaimView[]>('/leave/claims'),
  ]);
  const found = all
    .filter(
      (c) =>
        c.workDate >= request.from &&
        c.workDate <= request.to &&
        employmentInScope(workforce, c.employmentId),
    )
    .sort((a, b) => a.workDate.localeCompare(b.workDate));

  return [
    {
      name: sheetTitle(t, 'claims'),
      heading: headingOf(request, reportTitle(t, 'claims'), { workforce }),
      columns: claimColumns(t),
      rows: found.map((c) => claimRow(request, workforce, c)),
    },
    claimTotalsSheet(request, workforce, found),
  ];
};
