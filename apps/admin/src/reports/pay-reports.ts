import type {
  CompensationAdjustmentView,
  CompensationComponentView,
} from '@work/compensation/contracts';
import type {
  DeductionDefinitionView,
  DeductionLineView,
  EarningLineView,
  PayrollPeriodView,
  PayrollResultView,
  PayrollRunView,
} from '@work/payroll/contracts';

import {
  civil,
  codeLabel,
  fromBasisPoints,
  fromMinor,
  headingOf,
  personCells,
  personColumns,
  reportTitle,
  sheetTitle,
  shortDate,
  subTitle,
  sumMinor,
} from './cells';
import type { Translate } from '../shell/locale';
import type { ReportRequest } from './request';
import {
  allPages,
  employmentInScope,
  inBatches,
  listOf,
  loadWorkforce,
  may,
  must,
  nameIn,
  workforceFor,
  type Workforce,
} from './sources';
import type { CellValue, Column, Sheet } from './xlsx';

/**
 * The pay reports: a pay run's summary, its social security, and salary changes.
 *
 * Only for a reader who holds the payroll (or compensation) export **and** the salary viewer role:
 * the salary rule removes every pay permission from a session without that role, so the API
 * refuses these reads for anybody else, HR manager included. Amounts are written exactly as Payroll
 * published them, in the currency's own decimals (three for the Jordanian dinar).
 */

interface Lines<TLine> {
  readonly items: readonly TLine[];
}

interface RunFacts {
  readonly run: PayrollRunView;
  readonly period?: PayrollPeriodView;
  readonly workforce: Workforce;
  readonly results: readonly PayrollResultView[];
  readonly earnings: ReadonlyMap<string, readonly EarningLineView[]>;
  readonly deductions: ReadonlyMap<string, readonly DeductionLineView[]>;
  readonly cut: boolean;
}

const loadRun = async (request: ReportRequest, withEarnings: boolean): Promise<RunFacts> => {
  const runId = request.runId ?? '';
  const run = await must<PayrollRunView>(`/payroll/runs/${encodeURIComponent(runId)}`);
  const [periods, results, workforce] = await Promise.all([
    allPages<PayrollPeriodView>('/payroll/periods', { size: 200, required: false }),
    allPages<PayrollResultView>(`/payroll/runs/${encodeURIComponent(runId)}/results`, {
      size: 200,
    }),
    loadWorkforce(request.language),
  ]);
  const found = results?.items ?? [];
  const [earningLists, deductionLists] = await Promise.all([
    withEarnings
      ? inBatches(found, 6, (result) =>
          must<Lines<EarningLineView>>(`/payroll/results/${result.payrollResultId}/earnings`),
        )
      : Promise.resolve([]),
    inBatches(found, 6, (result) =>
      must<Lines<DeductionLineView>>(`/payroll/results/${result.payrollResultId}/deductions`),
    ),
  ]);
  const period = periods?.items.find((p) => p.payrollPeriodId === run.payrollPeriodId);
  return {
    run,
    ...(period === undefined ? {} : { period }),
    workforce,
    results: [...found].sort((a, b) =>
      (workforce.byEmployment.get(a.employmentId)?.number ?? a.employmentId).localeCompare(
        workforce.byEmployment.get(b.employmentId)?.number ?? b.employmentId,
      ),
    ),
    earnings: new Map(found.map((r, i) => [r.payrollResultId, earningLists[i]?.items ?? []])),
    deductions: new Map(found.map((r, i) => [r.payrollResultId, deductionLists[i]?.items ?? []])),
    cut: (results?.cut ?? false) || workforce.cut,
  };
};

const runPeriod = (request: ReportRequest, facts: RunFacts): string => {
  const { t } = request;
  const period =
    facts.period === undefined
      ? ''
      : `${facts.period.code} · ${shortDate(facts.period.periodStart)} – ${shortDate(facts.period.periodEnd)}`;
  return [
    `${t('admin.reports.heading.payRun')} ${String(facts.run.runSequence)}`,
    period,
    codeLabel(t, 'runStatus', facts.run.status) ?? '',
  ]
    .filter((part) => part !== '')
    .join(' · ');
};

const runNotes = (request: ReportRequest, facts: RunFacts): string[] => [
  ...(facts.run.status === 'finalized' ? [] : [request.t('admin.reports.heading.notFinal')]),
  ...(facts.cut ? [request.t('admin.reports.heading.cut')] : []),
];

// 12. Payroll summary ------------------------------------------------------------------------------

type Listed<TItem> = { readonly items: readonly TItem[] } | readonly TItem[];

interface PayNames {
  readonly earnings: ReadonlyMap<string, string>;
  readonly deductions: ReadonlyMap<string, string>;
}

const payNames = async (request: ReportRequest, facts: RunFacts): Promise<PayNames> => {
  const { language } = request;
  const group = encodeURIComponent(facts.run.payrollGroupId);
  const [components, definitions] = await Promise.all([
    may<Listed<CompensationComponentView>>('/compensation/components'),
    may<Listed<DeductionDefinitionView>>(`/payroll/deduction-definitions?payrollGroupId=${group}`),
  ]);
  return {
    earnings: new Map(listOf(components).map((c) => [c.code, nameIn(c.name, language) ?? c.code])),
    deductions: new Map(
      listOf(definitions).map((d) => [d.code, nameIn(d.name, language) ?? d.code]),
    ),
  };
};

interface Coded {
  readonly code: string;
  readonly amount: { readonly amountMinor: string };
}

const earningsOf = (facts: RunFacts, id: string): Coded[] =>
  (facts.earnings.get(id) ?? []).map((l) => ({ code: l.componentCode, amount: l.amount }));

const deductionsOf = (facts: RunFacts, id: string): Coded[] =>
  (facts.deductions.get(id) ?? []).map((l) => ({ code: l.deductionCode, amount: l.amount }));

const codesOf = (lines: readonly Coded[]): string[] =>
  [...new Set(lines.map((l) => l.code))].sort();

const sumOf = (lines: readonly Coded[], code: string, exponent: number): string | undefined =>
  fromMinor(
    sumMinor(lines.filter((l) => l.code === code).map((l) => l.amount.amountMinor)),
    exponent,
  );

interface PayLayout {
  readonly facts: RunFacts;
  readonly names: PayNames;
  readonly earningCodes: readonly string[];
  readonly deductionCodes: readonly string[];
  readonly exponent: number;
}

const moneyColumn = (header: string, exponent: number): Column => ({
  header,
  kind: 'money',
  decimals: exponent,
  width: 15,
});

const payColumns = (t: Translate, layout: PayLayout): Column[] => {
  const money = (header: string) => moneyColumn(header, layout.exponent);
  const label = (names: ReadonlyMap<string, string>, code: string) =>
    names.get(code) ?? codeLabel(t, 'pay', code) ?? code;
  return [
    ...personColumns(t),
    { header: t('admin.reports.column.currency'), width: 9 },
    ...layout.earningCodes.map((code) => money(label(layout.names.earnings, code))),
    money(t('admin.reports.column.gross')),
    ...layout.deductionCodes.map((code) => money(label(layout.names.deductions, code))),
    money(t('admin.reports.column.totalDeductions')),
    money(t('admin.reports.column.net')),
  ];
};

const payRow = (layout: PayLayout, result: PayrollResultView): CellValue[] => {
  const { facts } = layout;
  const earnings = earningsOf(facts, result.payrollResultId);
  const deductions = deductionsOf(facts, result.payrollResultId);
  return [
    ...personCells(facts.workforce.byEmployment.get(result.employmentId), result.employmentId),
    result.currencyCode,
    ...layout.earningCodes.map((code) => sumOf(earnings, code, result.currencyExponent)),
    result.gross.amount,
    ...layout.deductionCodes.map((code) => sumOf(deductions, code, result.currencyExponent)),
    result.totalDeductions.amount,
    result.net.amount,
  ];
};

const payTotalsRows = (t: Translate, layout: PayLayout): CellValue[][] => {
  const { facts, exponent, names } = layout;
  const ids = facts.results.map((r) => r.payrollResultId);
  const earnings = ids.flatMap((id) => earningsOf(facts, id));
  const deductions = ids.flatMap((id) => deductionsOf(facts, id));
  const total = (pick: (r: PayrollResultView) => string) =>
    fromMinor(sumMinor(facts.results.map(pick)), exponent);
  return [
    ...layout.earningCodes.map((code) => [
      names.earnings.get(code) ?? code,
      sumOf(earnings, code, exponent),
    ]),
    [t('admin.reports.column.gross'), total((r) => r.gross.amountMinor)],
    ...layout.deductionCodes.map((code) => [
      names.deductions.get(code) ?? code,
      sumOf(deductions, code, exponent),
    ]),
    [t('admin.reports.column.totalDeductions'), total((r) => r.totalDeductions.amountMinor)],
    [t('admin.reports.column.net'), total((r) => r.net.amountMinor)],
  ];
};

const runHeading = (request: ReportRequest, facts: RunFacts, title: string, extra: string[] = []) =>
  headingOf(request, title, {
    period: runPeriod(request, facts),
    notes: [...runNotes(request, facts), ...extra],
  });

const totalsColumns = (t: Translate, exponent: number): Column[] => [
  { header: t('admin.reports.column.line'), width: 34 },
  moneyColumn(t('admin.reports.column.amount'), exponent),
];

export const payrollSummary = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t } = request;
  const facts = await loadRun(request, true);
  const ids = facts.results.map((r) => r.payrollResultId);
  const layout: PayLayout = {
    facts,
    names: await payNames(request, facts),
    earningCodes: codesOf(ids.flatMap((id) => earningsOf(facts, id))),
    deductionCodes: codesOf(ids.flatMap((id) => deductionsOf(facts, id))),
    exponent: facts.results[0]?.currencyExponent ?? 3,
  };
  const people = `${t('admin.reports.measure.people')}: ${String(facts.results.length)}`;
  return [
    {
      name: sheetTitle(t, 'payroll'),
      heading: runHeading(request, facts, reportTitle(t, 'payroll-summary')),
      columns: payColumns(t, layout),
      rows: facts.results.map((result) => payRow(layout, result)),
    },
    {
      name: sheetTitle(t, 'totals'),
      heading: [...runHeading(request, facts, subTitle(t, 'payroll-summary', 'totals')), people],
      columns: totalsColumns(t, layout.exponent),
      rows: payTotalsRows(t, layout),
    },
  ];
};

// 13. Social security ------------------------------------------------------------------------------

/** A deduction line is social security when the country pack recorded an employer's share on it. */
export const isSocialSecurity = (line: DeductionLineView): boolean =>
  line.detail.statutory?.employerRateBasisPoints !== undefined ||
  line.detail.statutory?.employerContributionMinor !== undefined;

interface Contribution {
  readonly result: PayrollResultView;
  readonly lines: readonly DeductionLineView[];
  readonly employee: bigint;
  readonly employer: bigint;
}

const contributionsOf = (facts: RunFacts): Contribution[] =>
  facts.results.flatMap((result) => {
    const lines = (facts.deductions.get(result.payrollResultId) ?? []).filter(isSocialSecurity);
    if (lines.length === 0) return [];
    return [
      {
        result,
        lines,
        employee: sumMinor(lines.map((l) => l.amount.amountMinor)),
        employer: sumMinor(lines.map((l) => l.detail.statutory?.employerContributionMinor)),
      },
    ];
  });

const contributionRow = (t: Translate, facts: RunFacts, c: Contribution): CellValue[] => {
  const { result, lines } = c;
  const exponent = result.currencyExponent;
  const statutory = lines[0]?.detail.statutory;
  const wage = lines.find((l) => l.detail.statutory?.contributionWageMinor !== undefined)?.detail
    .statutory?.contributionWageMinor;
  const toCheck = lines.some((l) => (l.detail.statutory?.warnings.length ?? 0) > 0);
  return [
    ...personCells(facts.workforce.byEmployment.get(result.employmentId), result.employmentId),
    result.currencyCode,
    fromMinor(wage, exponent),
    fromBasisPoints(statutory?.employeeRateBasisPoints),
    fromMinor(c.employee, exponent),
    fromBasisPoints(statutory?.employerRateBasisPoints),
    fromMinor(c.employer, exponent),
    fromMinor(c.employee + c.employer, exponent),
    toCheck ? t('admin.reports.value.check') : '',
  ];
};

const contributionColumns = (t: Translate, exponent: number): Column[] => {
  const money = (header: string) => moneyColumn(header, exponent);
  return [
    ...personColumns(t),
    { header: t('admin.reports.column.currency'), width: 9 },
    money(t('admin.reports.column.contributionWage')),
    { header: t('admin.reports.column.employeeRate'), kind: 'percent' },
    money(t('admin.reports.column.employeeShare')),
    { header: t('admin.reports.column.employerRate'), kind: 'percent' },
    money(t('admin.reports.column.employerShare')),
    money(t('admin.reports.column.totalContribution')),
    { header: t('admin.reports.column.toCheck'), width: 12 },
  ];
};

export const socialSecurity = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t } = request;
  const facts = await loadRun(request, false);
  const exponent = facts.results[0]?.currencyExponent ?? 3;
  const found = contributionsOf(facts);
  const employeeTotal = found.reduce((sum, c) => sum + c.employee, 0n);
  const employerTotal = found.reduce((sum, c) => sum + c.employer, 0n);
  const people = `${t('admin.reports.measure.people')}: ${String(found.length)}`;
  return [
    {
      name: sheetTitle(t, 'socialSecurity'),
      heading: runHeading(request, facts, reportTitle(t, 'social-security')),
      columns: contributionColumns(t, exponent),
      rows: found.map((c) => contributionRow(t, facts, c)),
    },
    {
      name: sheetTitle(t, 'totals'),
      heading: runHeading(request, facts, subTitle(t, 'social-security', 'totals'), [people]),
      columns: totalsColumns(t, exponent),
      rows: [
        [t('admin.reports.column.employeeShare'), fromMinor(employeeTotal, exponent)],
        [t('admin.reports.column.employerShare'), fromMinor(employerTotal, exponent)],
        [
          t('admin.reports.column.totalContribution'),
          fromMinor(employeeTotal + employerTotal, exponent),
        ],
      ],
    },
  ];
};

// 14. Salary changes -------------------------------------------------------------------------------

const changeColumns = (t: Translate): Column[] => [
  ...personColumns(t),
  { header: t('admin.reports.column.payItem'), width: 22 },
  { header: t('admin.reports.column.changeType'), width: 18 },
  { header: t('admin.reports.column.before'), kind: 'decimal', width: 14 },
  { header: t('admin.reports.column.after'), kind: 'decimal', width: 14 },
  { header: t('admin.reports.column.difference'), kind: 'decimal', width: 14 },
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
