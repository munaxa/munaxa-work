import type {
  PaymentInstructionView,
  PayrollPeriodView,
  PayrollRunView,
} from '@work/payroll/contracts';

import { actorJobs } from '../shell/actors';
import type { JobPerson } from '../shell/choices';

import { civil, fromMinor, headingOf, reportTitle, sheetTitle, shortDate, subTitle } from './cells';
import { nameOf } from './pay-audit-report';
import type { ReportRequest } from './request';
import { allPages, loadWorkforce, must, type Workforce } from './sources';
import type { CellValue, Column, Sheet } from './xlsx';

/**
 * The bank transfer list of one finalized pay run (ADR-0096; owner, 8 Dec 2026: "build them all").
 *
 * **Transfers**: one line per employee with an IBAN, with the columns every Jordan bank's salary
 * upload asks for (IBAN, beneficiary name, amount, currency, value date, details, reference) and
 * the Central Bank of Jordan purpose code 0203, "private sector staff salaries" (CBJ purpose code
 * list, confirmed by a second bank's copy). Each bank has its own upload template, so the columns
 * are meant to be copied into it; no bank's format is imitated here.
 *
 * **To check**: whoever has no account recorded (paid by other means, or not at all until one is)
 * and whoever's account changed since their last paid run. A changed IBAN is the classic payroll
 * fraud, and the person releasing the payment (`payroll.payment`) is not the one who records
 * accounts (`payroll.manage`). So this sheet also says who recorded each account and when (security
 * review of work#133, L-2): the releaser cannot read the account history itself.
 */

/** CBJ payment purpose code for private sector salaries, for transfers in Jordanian dinars. */
export const JORDAN_SALARY_PURPOSE = '0203';

interface TransferFacts {
  readonly run: PayrollRunView;
  readonly period?: PayrollPeriodView;
  readonly payments: readonly PaymentInstructionView[];
  readonly workforce: Workforce;
  readonly cut: boolean;
}

type Names = ReadonlyMap<string, JobPerson>;

const recorderNames = (request: ReportRequest, facts: TransferFacts): Promise<Names> =>
  actorJobs(
    facts.payments.map((payment) => payment.payeeAccountRecordedBy),
    new Map(
      facts.workforce.all.map((e) => [
        e.employmentId,
        {
          employmentId: e.employmentId,
          number: e.number,
          ended: false,
          ...(e.name === undefined ? {} : { name: e.name }),
        },
      ]),
    ),
    request.language,
  );

const loadTransfers = async (request: ReportRequest): Promise<TransferFacts> => {
  const runId = encodeURIComponent(request.runId ?? '');
  const run = await must<PayrollRunView>(`/payroll/runs/${runId}`);
  const [periods, payments, workforce] = await Promise.all([
    allPages<PayrollPeriodView>('/payroll/periods', { size: 200, required: false }),
    allPages<PaymentInstructionView>(`/payroll/runs/${runId}/payment-instructions`, {
      size: 200,
    }),
    loadWorkforce(request.language),
  ]);
  const period = periods?.items.find((p) => p.payrollPeriodId === run.payrollPeriodId);
  return {
    run,
    ...(period === undefined ? {} : { period }),
    payments: (payments?.items ?? []).filter(
      (payment) =>
        request.employmentId === undefined || payment.employmentId === request.employmentId,
    ),
    workforce,
    cut: (payments?.cut ?? false) || workforce.cut,
  };
};

const heading = (request: ReportRequest, facts: TransferFacts, title: string): string[] => {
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
      ...(facts.run.status === 'finalized' ? [] : [t('admin.reports.heading.transferNotFinal')]),
      ...(facts.cut ? [t('admin.reports.heading.cut')] : []),
      t('admin.reports.heading.transferNote'),
    ],
  });
};

const purposeOf = (payment: PaymentInstructionView): string =>
  payment.amount.currencyCode === 'JOD' ? JORDAN_SALARY_PURPOSE : '';

const checkOf = (request: ReportRequest, payment: PaymentInstructionView): string => {
  if (payment.payeeAccountRef === undefined) return request.t('admin.reports.value.noAccount');
  if (payment.payeeAccountSincePrevious === 'changed') {
    return request.t('admin.reports.value.accountChanged');
  }
  if (payment.payeeAccountSincePrevious === 'first') {
    return request.t('admin.reports.value.accountFirst');
  }
  return '';
};

const transferRow = (
  request: ReportRequest,
  facts: TransferFacts,
  payment: PaymentInstructionView,
): CellValue[] => {
  const employee = facts.workforce.byEmployment.get(payment.employmentId);
  const code = facts.period?.code ?? '';
  return [
    employee?.number ?? payment.employmentId,
    employee?.name ?? '',
    payment.payeeAccountHolder ?? '',
    payment.payeeAccountRef ?? '',
    payment.amount.currencyCode,
    fromMinor(payment.amount.amountMinor, payment.amount.currencyExponent),
    payment.paymentDate,
    purposeOf(payment),
    request.t('admin.reports.value.salaryFor').replace('{period}', code),
    payment.paymentReference,
    checkOf(request, payment),
  ];
};

const recordedCells = (names: Names, payment: PaymentInstructionView): CellValue[] => [
  nameOf(names, payment.payeeAccountRecordedBy) ?? '',
  civil(payment.payeeAccountRecordedAt) ?? '',
];

const recordedColumns = (request: ReportRequest): Column[] => [
  { header: request.t('admin.reports.column.accountRecordedBy'), width: 28 },
  { header: request.t('admin.reports.column.accountRecordedOn'), kind: 'date' },
];

const columnsOf = (request: ReportRequest, exponent: number): Column[] => {
  const { t } = request;
  return [
    { header: t('admin.reports.column.number'), width: 18 },
    { header: t('admin.reports.column.name'), width: 28 },
    { header: t('admin.reports.column.accountHolder'), width: 28 },
    { header: t('admin.reports.column.iban'), width: 34 },
    { header: t('admin.reports.column.currency'), width: 9 },
    { header: t('admin.reports.column.amount'), kind: 'money', decimals: exponent, width: 15 },
    { header: t('admin.reports.column.valueDate'), kind: 'date' },
    { header: t('admin.reports.column.purposeCode'), width: 12 },
    { header: t('admin.reports.column.paymentDetails'), width: 26 },
    { header: t('admin.reports.column.paymentReference'), width: 40 },
    { header: t('admin.reports.column.accountCheck'), width: 34 },
  ];
};

export const bankTransfer = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t } = request;
  const facts = await loadTransfers(request);
  const names = await recorderNames(request, facts);
  const exponent = facts.payments[0]?.amount.currencyExponent ?? 3;
  const ordered = [...facts.payments].sort((a, b) =>
    (facts.workforce.byEmployment.get(a.employmentId)?.number ?? a.employmentId).localeCompare(
      facts.workforce.byEmployment.get(b.employmentId)?.number ?? b.employmentId,
    ),
  );
  const paid = ordered.filter((payment) => payment.payeeAccountRef !== undefined);
  const toCheck = ordered.filter(
    (payment) =>
      payment.payeeAccountRef === undefined || payment.payeeAccountSincePrevious !== 'same',
  );
  return [
    {
      name: sheetTitle(t, 'transfers'),
      heading: heading(request, facts, reportTitle(t, 'bank-transfer')),
      columns: columnsOf(request, exponent),
      rows: paid.map((payment) => transferRow(request, facts, payment)),
    },
    {
      name: sheetTitle(t, 'toCheck'),
      heading: heading(request, facts, subTitle(t, 'bank-transfer', 'toCheck')),
      columns: [...columnsOf(request, exponent), ...recordedColumns(request)],
      rows: toCheck.map((payment) => [
        ...transferRow(request, facts, payment),
        ...recordedCells(names, payment),
      ]),
    },
  ];
};
