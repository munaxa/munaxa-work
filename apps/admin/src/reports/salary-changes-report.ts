import type {
  CompensationAdjustmentView,
  CompensationComponentView,
} from '@work/compensation/contracts';

import type { Translate } from '../shell/locale';
import {
  civil,
  codeLabel,
  fromMinor,
  headingOf,
  personCells,
  personColumns,
  reportTitle,
  sheetTitle,
} from './cells';
import type { ReportRequest } from './request';
import {
  allPages,
  employmentInScope,
  listOf,
  may,
  nameIn,
  workforceFor,
  type Workforce,
} from './sources';
import type { CellValue, Column, Sheet } from './xlsx';

/**
 * Report 14: salary changes that took effect in a period. Only for a reader holding the
 * compensation export and the salary viewer role (see pay-reports.ts).
 */

type Listed<TItem> = { readonly items: readonly TItem[] } | readonly TItem[];

// 14. Salary changes -------------------------------------------------------------------------------

const changeColumns = (t: Translate): Column[] => [
  ...personColumns(t),
  { header: t('admin.reports.column.payItem'), width: 22 },
  { header: t('admin.reports.column.changeType'), width: 18 },
  { header: t('admin.reports.column.before'), kind: 'money', decimals: 3, width: 14 },
  { header: t('admin.reports.column.after'), kind: 'money', decimals: 3, width: 14 },
  { header: t('admin.reports.column.difference'), kind: 'money', decimals: 3, width: 14 },
  { header: t('admin.reports.column.currency'), width: 9 },
  { header: t('admin.reports.column.effectiveFrom'), kind: 'date' },
  { header: t('admin.reports.column.reason'), width: 20 },
  { header: t('admin.reports.column.approval'), width: 14 },
  { header: t('admin.reports.column.recordedOn'), kind: 'date' },
];

const differenceOf = (a: CompensationAdjustmentView): string | undefined => {
  if (a.newAmount === undefined || a.previousAmount === undefined) return undefined;
  const change = BigInt(a.newAmount.amountMinor) - BigInt(a.previousAmount.amountMinor);
  return fromMinor(change, a.newAmount.currencyExponent);
};

const changeRow = (
  t: Translate,
  workforce: Workforce,
  componentNames: ReadonlyMap<string, string>,
  a: CompensationAdjustmentView,
): CellValue[] => [
  ...personCells(workforce.byEmployment.get(a.employmentId), a.employmentId),
  a.componentId === undefined ? '' : (componentNames.get(a.componentId) ?? ''),
  codeLabel(t, 'adjustment', a.adjustmentType),
  a.previousAmount?.amount,
  a.newAmount?.amount,
  differenceOf(a),
  a.newAmount?.currencyCode ?? a.previousAmount?.currencyCode,
  a.effectiveFrom,
  codeLabel(t, 'reason', a.reasonCode),
  codeLabel(t, 'approvalState', a.approvalState),
  civil(a.recordedAt),
];

export const salaryChanges = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t, language } = request;
  const [workforce, adjustments, components] = await Promise.all([
    workforceFor(request, request.to),
    allPages<CompensationAdjustmentView>('/compensation/adjustments', { size: 100 }),
    may<Listed<CompensationComponentView>>('/compensation/components'),
  ]);
  const componentNames = new Map(
    listOf(components).map((c) => [c.componentId, nameIn(c.name, language) ?? c.code]),
  );
  const found = (adjustments?.items ?? [])
    .filter(
      (a) =>
        a.effectiveFrom >= request.from &&
        a.effectiveFrom <= request.to &&
        employmentInScope(workforce, a.employmentId),
    )
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  return [
    {
      name: sheetTitle(t, 'salaryChanges'),
      heading: headingOf(request, reportTitle(t, 'salary-changes'), {
        workforce,
        notes: adjustments?.cut === true ? [t('admin.reports.heading.cut')] : [],
      }),
      columns: changeColumns(t),
      rows: found.map((a) => changeRow(t, workforce, componentNames, a)),
    },
  ];
};
