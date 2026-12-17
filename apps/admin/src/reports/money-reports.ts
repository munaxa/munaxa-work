import type {
  CompensationComponentView,
  RecurringCompensationView,
} from '@work/compensation/contracts';
import type { LeaveBalanceView, LeavePolicyView } from '@work/leave/contracts';
import type { LoanView } from '@work/loans/contracts';

import type { Translate } from '../shell/locale';
import {
  codeLabel,
  fromMinor,
  headingOf,
  personCells,
  personColumns,
  reportTitle,
  sheetTitle,
} from './cells';
import { daysBetween, type ReportRequest } from './request';
import {
  allPages,
  employedOn,
  employmentInScope,
  inBatches,
  listOf,
  may,
  must,
  nameIn,
  scoped,
  workforceFor,
  type Employee,
  type Workforce,
} from './sources';
import type { CellValue, Column, Sheet } from './xlsx';

/**
 * The four reports about money the leading HR systems give most often (owner pick, 13 Dec 2026):
 * the salary register, what unused annual leave and end-of-service pay would cost on a date, and
 * the loans still to be repaid.
 *
 * All four need a pay export permission, which the salary rule takes from anybody without the
 * salary viewer role. The liabilities are estimates on the rules Payroll pays by when a job ends
 * (Labour Law Art. 63 and Art. 32), not amounts anybody owes yet; each file says so.
 */

type Listed<T> = { readonly items: readonly T[] } | readonly T[];

/** Recurring items that are not pay for work, so never part of the fixed monthly pay. */
const NOT_WAGE = new Set(['jo.expense_reimbursement', 'jo.overtime', 'jo.end_of_service']);
const COUNTED = new Set(['approved', 'not_required']);
/** Article 63 prices a day of leave at a thirtieth of the month; a day is 480 minutes. */
const DAYS_A_MONTH = 30n;
const DAY_MINUTES = 480n;
const DAYS_A_YEAR = 365n;

/** `a × b ÷ c`, rounded half up, exactly. */
const scaled = (a: bigint, b: bigint, c: bigint): bigint => (a * b * 2n + c) / (2n * c);

interface Pay {
  readonly byComponent: ReadonlyMap<string, bigint>;
  readonly fixedMinor: bigint;
  readonly currency: string;
  readonly exponent: number;
}

interface PayFacts {
  readonly workforce: Workforce;
  readonly people: readonly Employee[];
  readonly pay: ReadonlyMap<string, Pay>;
  readonly components: readonly CompensationComponentView[];
  readonly cut: boolean;
}

const payOf = (
  records: readonly RecurringCompensationView[],
  treatment: ReadonlyMap<string, string>,
): Pay => {
  const byComponent = new Map<string, bigint>();
  let fixedMinor = 0n;
  for (const record of records) {
    const minor = BigInt(record.amount.amountMinor);
    byComponent.set(record.componentId, (byComponent.get(record.componentId) ?? 0n) + minor);
    if (!NOT_WAGE.has(treatment.get(record.componentId) ?? '')) fixedMinor += minor;
  }
  const first = records[0]?.amount;
  return {
    byComponent,
    fixedMinor,
    currency: first?.currencyCode ?? '',
    exponent: first?.currencyExponent ?? 3,
  };
};

/** Everybody employed on the date, inside the chosen department, with their recurring pay. */
const loadPay = async (request: ReportRequest): Promise<PayFacts> => {
  const asOf = request.from;
  const [workforce, recurring, components] = await Promise.all([
    workforceFor(request, asOf),
    allPages<RecurringCompensationView>(`/compensation/recurring?effectiveOn=${asOf}`, {
      size: 200,
    }),
    may<Listed<CompensationComponentView>>('/compensation/components'),
  ]);
  const listed = listOf(components);
  const treatment = new Map(listed.map((c) => [c.componentId, c.payrollTreatmentCode]));
  const mine = new Map<string, RecurringCompensationView[]>();
  for (const record of recurring?.items ?? []) {
    if (!COUNTED.has(record.approvalState)) continue;
    mine.set(record.employmentId, [...(mine.get(record.employmentId) ?? []), record]);
  }
  const people = scoped(workforce).filter((employee) => employedOn(employee, asOf));
  return {
    workforce,
    people,
    pay: new Map([...mine.entries()].map(([id, records]) => [id, payOf(records, treatment)])),
    components: listed,
    cut: workforce.cut || recurring?.cut === true,
  };
};

const money = (minor: bigint | undefined, pay: Pay | undefined): string | undefined =>
  minor === undefined || pay === undefined ? undefined : fromMinor(minor, pay.exponent);

const moneyColumn = (header: string): Column => ({ header, kind: 'decimal' });

const notesOf = (request: ReportRequest, facts: PayFacts, note: string): string[] => [
  request.t(note),
  ...(facts.cut && !facts.workforce.cut ? [request.t('admin.reports.heading.cut')] : []),
];

const heading = (request: ReportRequest, facts: PayFacts, id: string, note: string): string[] =>
  headingOf(request, reportTitle(request.t, id), {
    workforce: facts.workforce,
    notes: notesOf(request, facts, note),
  });

// Salary register ----------------------------------------------------------------------------------

export const salaryRegister = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t, language } = request;
  const facts = await loadPay(request);
  const used = new Set([...facts.pay.values()].flatMap((pay) => [...pay.byComponent.keys()]));
  const shown = facts.components.filter((c) => used.has(c.componentId));
  return [
    {
      name: sheetTitle(t, 'salaryRegister'),
      heading: heading(request, facts, 'salary-register', 'admin.reports.heading.registerNote'),
      columns: [
        ...personColumns(t),
        { header: t('admin.reports.column.position'), width: 22 },
        { header: t('admin.reports.column.currency'), width: 9 },
        ...shown.map((c) => moneyColumn(nameIn(c.name, language) ?? c.code)),
        moneyColumn(t('admin.reports.column.fixedPay')),
      ],
      rows: facts.people.map((employee): CellValue[] => {
        const pay = facts.pay.get(employee.employmentId);
        return [
          ...personCells(employee, employee.employmentId),
          employee.position ?? '',
          pay?.currency,
          ...shown.map((c) => money(pay?.byComponent.get(c.componentId), pay)),
          money(pay?.fixedMinor, pay),
        ];
      }),
    },
  ];
};

// Leave liability ----------------------------------------------------------------------------------

/** Unused annual leave on the date: days already earned and not taken, in minutes. */
const unusedMinutes = async (request: ReportRequest): Promise<Map<string, number>> => {
  const asOf = request.from;
  const [balances, policies] = await Promise.all([
    allPages<LeaveBalanceView>('/leave/balances', { size: 200 }),
    must<Listed<LeavePolicyView>>('/leave/policies'),
  ]);
  const annual = new Set(
    listOf(policies)
      .filter((p) => p.accrualMethod === 'service_band')
      .map((p) => p.leaveTypeId),
  );
  const out = new Map<string, number>();
  for (const b of balances?.items ?? []) {
    if (!annual.has(b.leaveTypeId) || b.leaveYearStart > asOf || b.leaveYearEnd < asOf) continue;
    // `availableMinutes` already leaves out the part of the year not earned yet (7 Dec 2026).
    const earned = Math.max(0, b.availableMinutes);
    out.set(b.employmentId, (out.get(b.employmentId) ?? 0) + earned);
  }
  return out;
};

export const leaveLiability = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t } = request;
  const [facts, unused] = await Promise.all([loadPay(request), unusedMinutes(request)]);
  return [
    {
      name: sheetTitle(t, 'leaveLiability'),
      heading: heading(
        request,
        facts,
        'leave-liability',
        'admin.reports.heading.leaveLiabilityNote',
      ),
      columns: [
        ...personColumns(t),
        { header: t('admin.reports.column.currency'), width: 9 },
        moneyColumn(t('admin.reports.column.fixedPay')),
        moneyColumn(t('admin.reports.column.dailyWage')),
        { header: t('admin.reports.column.unusedDays'), kind: 'decimal' },
        moneyColumn(t('admin.reports.column.liability')),
      ],
      rows: facts.people.map((employee): CellValue[] => {
        const pay = facts.pay.get(employee.employmentId);
        const minutes = unused.get(employee.employmentId) ?? 0;
        const fixed = pay?.fixedMinor ?? 0n;
        return [
          ...personCells(employee, employee.employmentId),
          pay?.currency,
          money(fixed, pay),
          money(scaled(fixed, 1n, DAYS_A_MONTH), pay),
          Math.round((minutes / Number(DAY_MINUTES)) * 100) / 100,
          money(scaled(fixed, BigInt(minutes), DAYS_A_MONTH * DAY_MINUTES), pay),
        ];
      }),
    },
  ];
};

// End-of-service liability -------------------------------------------------------------------------

const OUTSIDE_SSC = 'outside_ssc_other';

type SscCategory = string | undefined;

/** Each person's social security category, as recorded on their Jordan payroll profile. */
const categoriesOf = async (people: readonly Employee[]): Promise<Map<string, SscCategory>> => {
  const found = await inBatches(people.slice(0, 500), 8, async (employee) =>
    may<{ readonly profile: { readonly ssc?: { readonly category?: string } } }>(
      `/payroll/employments/${encodeURIComponent(employee.employmentId)}/statutory-profiles/JO`,
    ),
  );
  return new Map(
    people
      .slice(0, 500)
      .map((employee, index) => [employee.employmentId, found[index]?.profile.ssc?.category]),
  );
};

const serviceDaysOf = (employee: Employee, asOf: string): number =>
  Math.max(0, daysBetween(employee.startDate, asOf) + 1);

const endOfServiceRow = (
  request: ReportRequest,
  facts: PayFacts,
  employee: Employee,
  category: SscCategory,
): CellValue[] => {
  const { t } = request;
  const pay = facts.pay.get(employee.employmentId);
  const days = serviceDaysOf(employee, request.from);
  const owed = category === OUTSIDE_SSC;
  const fixed = pay?.fixedMinor ?? 0n;
  return [
    ...personCells(employee, employee.employmentId),
    employee.startDate,
    days,
    Math.round((days / 365) * 100) / 100,
    category === undefined
      ? t('admin.reports.value.notRecorded')
      : codeLabel(t, 'sscCategory', category),
    pay?.currency,
    money(fixed, pay),
    owed ? money(scaled(fixed, BigInt(days), DAYS_A_YEAR), pay) : undefined,
  ];
};

export const endOfService = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t } = request;
  const facts = await loadPay(request);
  const categories = await categoriesOf(facts.people);
  return [
    {
      name: sheetTitle(t, 'endOfService'),
      heading: heading(request, facts, 'end-of-service', 'admin.reports.heading.endOfServiceNote'),
      columns: [
        ...personColumns(t),
        { header: t('admin.reports.column.startDate'), kind: 'date' },
        { header: t('admin.reports.column.serviceDays'), kind: 'integer' },
        { header: t('admin.reports.column.yearsOfService'), kind: 'decimal' },
        { header: t('admin.reports.column.sscCategory'), width: 22 },
        { header: t('admin.reports.column.currency'), width: 9 },
        moneyColumn(t('admin.reports.column.fixedPay')),
        moneyColumn(t('admin.reports.column.liability')),
      ],
      rows: facts.people.map((employee) =>
        endOfServiceRow(request, facts, employee, categories.get(employee.employmentId)),
      ),
    },
  ];
};

// Loans and advances ------------------------------------------------------------------------------

const loanMoney = (value: LoanView['amount'] | undefined): string | undefined =>
  value === undefined ? undefined : fromMinor(value.amountMinor, value.currencyExponent);

/** Cancelled, fully repaid, being repaid, or not known when Payroll could not be asked. */
const loanStatus = (loan: LoanView): string => {
  if (loan.state === 'cancelled') return 'cancelled';
  if (!loan.repaymentsKnown || loan.remaining === undefined) return 'unknown';
  return BigInt(loan.remaining.amountMinor) > 0n ? 'repaying' : 'repaid';
};

const loanColumns = (t: Translate): Column[] => [
  ...personColumns(t),
  { header: t('admin.reports.column.kind'), width: 16 },
  { header: t('admin.reports.column.recordedOn'), kind: 'date' },
  { header: t('admin.reports.column.firstMonth'), width: 10 },
  { header: t('admin.reports.column.currency'), width: 9 },
  moneyColumn(t('admin.reports.column.amount')),
  { header: t('admin.reports.column.instalments'), kind: 'integer' },
  moneyColumn(t('admin.reports.column.instalment')),
  moneyColumn(t('admin.reports.column.repaid')),
  moneyColumn(t('admin.reports.column.remaining')),
  { header: t('admin.reports.column.status'), width: 16 },
  { header: t('admin.reports.column.note'), width: 30 },
];

const loanRow = (t: Translate, workforce: Workforce, loan: LoanView): CellValue[] => [
  ...personCells(workforce.byEmployment.get(loan.employmentId), loan.employmentId),
  codeLabel(t, 'loanKind', loan.kind),
  loan.recordedAt.slice(0, 10),
  loan.firstPeriod,
  loan.amount.currencyCode,
  loanMoney(loan.amount),
  loan.instalmentCount,
  loanMoney(loan.instalment),
  loanMoney(loan.repaid),
  loanMoney(loan.remaining),
  codeLabel(t, 'loanStatus', loanStatus(loan)),
  loan.state === 'cancelled' ? (loan.cancelReason ?? loan.note) : loan.note,
];

/** Sheet 2: every instalment Payroll took, month by month, from finalized pay runs. */
const repaymentSheet = (t: Translate, workforce: Workforce, loans: readonly LoanView[]): Sheet => ({
  name: sheetTitle(t, 'loanRepayments'),
  heading: [sheetTitle(t, 'loanRepayments'), t('admin.reports.heading.repaymentsNote')],
  columns: [
    ...personColumns(t),
    { header: t('admin.reports.column.kind'), width: 16 },
    { header: t('admin.reports.column.recordedOn'), kind: 'date' },
    { header: t('admin.reports.column.month'), width: 10 },
    { header: t('admin.reports.column.currency'), width: 9 },
    moneyColumn(t('admin.reports.column.repaid')),
  ],
  rows: loans.flatMap((loan) =>
    loan.repayments.map((repayment): CellValue[] => [
      ...personCells(workforce.byEmployment.get(loan.employmentId), loan.employmentId),
      codeLabel(t, 'loanKind', loan.kind),
      loan.recordedAt.slice(0, 10),
      repayment.period,
      repayment.amount.currencyCode,
      loanMoney(repayment.amount),
    ]),
  ),
});

/**
 * Every loan and advance: open, fully repaid and cancelled, with what was repaid each month on a
 * second sheet (owner, 17 Dec 2026). The report's id stays `loans-outstanding` for saved links.
 */
export const loansOutstanding = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t } = request;
  const [workforce, loans] = await Promise.all([
    workforceFor(request, request.from),
    allPages<LoanView>('/loans', { size: 50 }),
  ]);
  const inScope = (loans?.items ?? []).filter((loan) =>
    employmentInScope(workforce, loan.employmentId),
  );
  return [
    {
      name: sheetTitle(t, 'loans'),
      heading: headingOf(request, reportTitle(t, 'loans-outstanding'), {
        workforce,
        notes: [
          t('admin.reports.heading.loansNote'),
          ...(loans?.cut === true ? [t('admin.reports.heading.cut')] : []),
        ],
      }),
      columns: loanColumns(t),
      rows: inScope.map((loan) => loanRow(t, workforce, loan)),
    },
    repaymentSheet(t, workforce, inScope),
  ];
};
