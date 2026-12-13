import type { LeaveBalanceView, LeaveRequestView, LeaveTypeView } from '@work/leave/contracts';

import type { Translate } from '../shell/locale';
import {
  civil,
  codeLabel,
  headingOf,
  inUnit,
  personCells,
  personColumns,
  reportTitle,
  sheetTitle,
  subTitle,
} from './cells';
import type { ReportRequest } from './request';
import { datesOf } from './request';
import {
  allPages,
  employmentInScope,
  listOf,
  must,
  nameIn,
  workforceFor,
  type Workforce,
} from './sources';
import type { CellValue, Column, Sheet } from './xlsx';

/**
 * The leave and claims reports: balances, leave taken, who is off, and overtime and reimbursement.
 *
 * Leave counts in minutes; a day-type leave is shown in days of 480 minutes and an hour-type leave
 * in hours, with the unit beside every figure. Requests carry the reason a person typed, which
 * these reports never copy into a file: the type, the dates and the state are what HR needs.
 *
 * Leave has no bulk export endpoint to ask, so `leave.export` is checked by the download route from
 * the session; every list read here is still checked by the API against the reader's own grants.
 */

interface LeaveFacts {
  readonly request: ReportRequest;
  readonly workforce: Workforce;
  readonly types: ReadonlyMap<string, LeaveTypeView>;
}

type LeaveTypes = { readonly items: readonly LeaveTypeView[] } | readonly LeaveTypeView[];

const loadLeave = async (request: ReportRequest, asOf: string): Promise<LeaveFacts> => {
  const [workforce, types] = await Promise.all([
    workforceFor(request, asOf),
    must<LeaveTypes>('/leave/types'),
  ]);
  return {
    request,
    workforce,
    types: new Map(listOf(types).map((type) => [type.leaveTypeId, type])),
  };
};

const typeName = (facts: LeaveFacts, id: string): string => {
  const type = facts.types.get(id);
  return type === undefined ? id : (nameIn(type.name, facts.request.language) ?? type.code);
};

/** Whether a row is of the one leave type the reader chose (always, when none was chosen). */
const ofType = (facts: LeaveFacts, leaveTypeId: string): boolean =>
  facts.request.leaveTypeId === undefined || facts.request.leaveTypeId === leaveTypeId;

/** The chosen leave type, named in the lines above the table. */
const typeNotes = (facts: LeaveFacts): string[] =>
  facts.request.leaveTypeId === undefined
    ? []
    : [
        `${facts.request.t('admin.reports.heading.leaveType')} ${typeName(facts, facts.request.leaveTypeId)}`,
      ];

const unitOf = (facts: LeaveFacts, id: string): string => facts.types.get(id)?.unit ?? 'days';

const unitLabel = (t: Translate, unit: string): string =>
  t(unit === 'hours' ? 'admin.reports.value.hours' : 'admin.reports.value.days');

const who = (facts: LeaveFacts, employmentId: string): string[] =>
  personCells(facts.workforce.byEmployment.get(employmentId), employmentId);

const numberOf = (workforce: Workforce, employmentId: string): string =>
  workforce.byEmployment.get(employmentId)?.number ?? employmentId;

const byPerson =
  <T extends { readonly employmentId: string }>(workforce: Workforce) =>
  (a: T, b: T): number =>
    numberOf(workforce, a.employmentId).localeCompare(numberOf(workforce, b.employmentId));

// 8. Leave balances --------------------------------------------------------------------------------

const BALANCE_FIGURES = [
  'opening',
  'carriedIn',
  'earned',
  'adjusted',
  'used',
  'lapsed',
  'carriedOut',
  'available',
  'notYetEarned',
];

const balanceColumns = (t: Translate): Column[] => [
  ...personColumns(t),
  { header: t('admin.reports.column.leaveType'), width: 20 },
  { header: t('admin.reports.column.unit'), width: 8 },
  { header: t('admin.reports.column.yearFrom'), kind: 'date' },
  { header: t('admin.reports.column.yearTo'), kind: 'date' },
  ...BALANCE_FIGURES.map((key): Column => ({
    header: t(`admin.reports.column.${key}`),
    kind: 'decimal',
  })),
];

const balanceRow = (facts: LeaveFacts, b: LeaveBalanceView): CellValue[] => {
  const unit = unitOf(facts, b.leaveTypeId);
  const figures = [
    b.openingMinutes,
    b.carriedInMinutes,
    b.accruedMinutes,
    b.adjustedMinutes,
    b.consumedMinutes,
    b.expiredMinutes,
    b.carriedOutMinutes,
    b.availableMinutes,
    b.notYetEarnedMinutes,
  ];
  return [
    ...who(facts, b.employmentId),
    typeName(facts, b.leaveTypeId),
    unitLabel(facts.request.t, unit),
    b.leaveYearStart,
    b.leaveYearEnd,
    ...figures.map((minutes) => inUnit(minutes, unit)),
  ];
};

export const leaveBalances = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t, from: asOf } = request;
  const facts = await loadLeave(request, asOf);
  const balances = await allPages<LeaveBalanceView>('/leave/balances', { size: 200 });
  const current = (balances?.items ?? []).filter(
    (b) =>
      b.leaveYearStart <= asOf &&
      b.leaveYearEnd >= asOf &&
      ofType(facts, b.leaveTypeId) &&
      employmentInScope(facts.workforce, b.employmentId),
  );
  return [
    {
      name: sheetTitle(t, 'balances'),
      heading: headingOf(request, reportTitle(t, 'leave-balances'), {
        workforce: facts.workforce,
        notes: [t('admin.reports.heading.balanceNote'), ...typeNotes(facts)],
      }),
      columns: balanceColumns(t),
      rows: current.sort(byPerson(facts.workforce)).map((b) => balanceRow(facts, b)),
    },
  ];
};

// 9. Leave taken -----------------------------------------------------------------------------------

/** States that are a request somebody actually made, not a draft nobody sent. */
const MADE = new Set([
  'submitted',
  'pending_approval',
  'approved',
  'taken',
  'closed',
  'rejected',
  'cancelled',
  'withdrawn',
]);
const COUNTS = new Set(['approved', 'taken', 'closed']);
const WAITING = new Set(['submitted', 'pending_approval']);

interface Found<TItem> {
  readonly items: readonly TItem[];
  readonly cut: boolean;
}

const requestsIn = async (facts: LeaveFacts): Promise<Found<LeaveRequestView>> => {
  const { from, to } = facts.request;
  const found = await allPages<LeaveRequestView>(`/leave/requests?fromDate=${from}&toDate=${to}`, {
    size: 200,
  });
  return {
    items: (found?.items ?? []).filter(
      (r) =>
        MADE.has(r.state) &&
        r.fromDate <= to &&
        r.toDate >= from &&
        ofType(facts, r.leaveTypeId) &&
        employmentInScope(facts.workforce, r.employmentId),
    ),
    cut: found?.cut === true,
  };
};

const requestColumns = (t: Translate): Column[] => [
  ...personColumns(t),
  { header: t('admin.reports.column.leaveType'), width: 20 },
  { header: t('admin.reports.column.from'), kind: 'date' },
  { header: t('admin.reports.column.to'), kind: 'date' },
  { header: t('admin.reports.column.amount'), kind: 'decimal' },
  { header: t('admin.reports.column.unit'), width: 8 },
  { header: t('admin.reports.column.status'), width: 16 },
  { header: t('admin.reports.column.waitingFor'), width: 16 },
  { header: t('admin.reports.column.requestedOn'), kind: 'date' },
  { header: t('admin.reports.column.approvedOn'), kind: 'date' },
];

const requestRow = (facts: LeaveFacts, r: LeaveRequestView): CellValue[] => {
  const { t } = facts.request;
  const unit = unitOf(facts, r.leaveTypeId);
  return [
    ...who(facts, r.employmentId),
    typeName(facts, r.leaveTypeId),
    r.fromDate,
    r.toDate,
    inUnit(r.totalMinutes, unit),
    unitLabel(t, unit),
    codeLabel(t, 'requestState', r.state),
    codeLabel(t, 'step', r.awaiting),
    civil(r.requestedAt),
    civil(r.approvedAt),
  ];
};

interface TypeTotal {
  count: number;
  minutes: number;
  waiting: number;
}

const totalsByType = (requests: readonly LeaveRequestView[]): Map<string, TypeTotal> => {
  const byType = new Map<string, TypeTotal>();
  for (const r of requests) {
    const counts = COUNTS.has(r.state);
    if (!counts && !WAITING.has(r.state)) continue;
    const held = byType.get(r.leaveTypeId) ?? { count: 0, minutes: 0, waiting: 0 };
    held.count += counts ? 1 : 0;
    held.minutes += counts ? r.totalMinutes : 0;
    held.waiting += counts ? 0 : 1;
    byType.set(r.leaveTypeId, held);
  }
  return byType;
};

const typeTotalsSheet = (
  facts: LeaveFacts,
  requests: readonly LeaveRequestView[],
  notes: string[],
): Sheet => {
  const { t } = facts.request;
  return {
    name: sheetTitle(t, 'byType'),
    heading: headingOf(facts.request, subTitle(t, 'leave-taken', 'byType'), {
      workforce: facts.workforce,
      notes,
    }),
    columns: [
      { header: t('admin.reports.column.leaveType'), width: 24 },
      { header: t('admin.reports.column.approvedRequests'), kind: 'integer' },
      { header: t('admin.reports.column.amount'), kind: 'decimal' },
      { header: t('admin.reports.column.unit'), width: 8 },
      { header: t('admin.reports.column.stillWaiting'), kind: 'integer' },
    ],
    rows: [...totalsByType(requests).entries()].map(([id, total]) => {
      const unit = unitOf(facts, id);
      return [
        typeName(facts, id),
        total.count,
        inUnit(total.minutes, unit),
        unitLabel(t, unit),
        total.waiting,
      ];
    }),
  };
};

const cutNotes = (t: Translate, cut: boolean): string[] =>
  cut ? [t('admin.reports.heading.cut')] : [];

export const leaveTaken = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t } = request;
  const facts = await loadLeave(request, request.to);
  const found = await requestsIn(facts);
  const requests = [...found.items].sort((a, b) => a.fromDate.localeCompare(b.fromDate));
  const notes = [...typeNotes(facts), ...cutNotes(t, found.cut)];
  return [
    {
      name: sheetTitle(t, 'requests'),
      heading: headingOf(request, reportTitle(t, 'leave-taken'), {
        workforce: facts.workforce,
        notes,
      }),
      columns: requestColumns(t),
      rows: requests.map((r) => requestRow(facts, r)),
    },
    typeTotalsSheet(facts, requests, notes),
  ];
};

// 10. Who is off -----------------------------------------------------------------------------------

const onDay = (requests: readonly LeaveRequestView[], date: string): LeaveRequestView[] =>
  requests.filter((r) => r.fromDate <= date && r.toDate >= date);

const calendarRow = (
  facts: LeaveFacts,
  employmentId: string,
  mine: readonly LeaveRequestView[],
  dates: readonly string[],
): CellValue[] => {
  const waitingMark = facts.request.t('admin.reports.value.waitingMark');
  const label = (r: LeaveRequestView): string =>
    `${typeName(facts, r.leaveTypeId)}${WAITING.has(r.state) ? ` ${waitingMark}` : ''}`;
  return [
    ...who(facts, employmentId),
    ...dates.map((date) => {
      const on = onDay(mine, date);
      return on.length === 0 ? undefined : on.map(label).join(', ');
    }),
  ];
};

const peopleOn = (requests: readonly LeaveRequestView[], states: ReadonlySet<string>): number =>
  new Set(requests.filter((r) => states.has(r.state)).map((r) => r.employmentId)).size;

export const whoIsOff = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t } = request;
  const facts = await loadLeave(request, request.to);
  const found = await requestsIn(facts);
  const live = found.items.filter((r) => COUNTS.has(r.state) || WAITING.has(r.state));
  const dates = datesOf(request.from, request.to);
  const people = [...new Set(live.map((r) => r.employmentId))].sort((a, b) =>
    numberOf(facts.workforce, a).localeCompare(numberOf(facts.workforce, b)),
  );
  const notes = [
    t('admin.reports.heading.waitingNote'),
    ...typeNotes(facts),
    ...cutNotes(t, found.cut),
  ];
  const heading = (title: string) =>
    headingOf(request, title, { workforce: facts.workforce, notes });

  return [
    {
      name: sheetTitle(t, 'calendar'),
      heading: heading(reportTitle(t, 'who-is-off')),
      columns: [
        ...personColumns(t),
        ...dates.map((date): Column => ({
          header: `${date.slice(8, 10)}/${date.slice(5, 7)}`,
          width: 12,
        })),
      ],
      rows: people.map((id) =>
        calendarRow(
          facts,
          id,
          live.filter((r) => r.employmentId === id),
          dates,
        ),
      ),
    },
    {
      name: sheetTitle(t, 'perDay'),
      heading: heading(subTitle(t, 'who-is-off', 'perDay')),
      columns: [
        { header: t('admin.reports.column.date'), kind: 'date' },
        { header: t('admin.reports.column.peopleOff'), kind: 'integer' },
        { header: t('admin.reports.column.stillWaiting'), kind: 'integer' },
      ],
      rows: dates.map((date) => {
        const on = onDay(live, date);
        return [date, peopleOn(on, COUNTS), peopleOn(on, WAITING)];
      }),
    },
  ];
};
