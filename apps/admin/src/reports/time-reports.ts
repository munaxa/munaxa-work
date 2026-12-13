import type { AttendanceDayView, AttendanceExceptionView } from '@work/attendance/contracts';

import {
  clockTime,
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
import { allPages, employmentInScope, must, workforceFor, type Workforce } from './sources';
import type { Translate } from '../shell/locale';
import type { CellValue, Column, Sheet } from './xlsx';

/**
 * The attendance reports: each day, late and early, and the month in one line per person.
 *
 * Built from Attendance's calculated days and its exceptions, the same figures the Attendance
 * screens show. A day is "present" when time was worked, "on leave" when Leave applied to it,
 * "absent" when it was a working day with absence and no leave, and a rest day or holiday otherwise.
 */

const DAY_PAGES = 200;

type DayStatus = 'present' | 'absent' | 'onLeave' | 'rest' | 'holiday' | 'pending';

export const statusOf = (day: AttendanceDayView): DayStatus => {
  if (day.state === 'pending') return 'pending';
  if (day.workedMinutes > 0) return 'present';
  if (day.leaveState === 'applied') return 'onLeave';
  if (day.dayKind === 'rest') return 'rest';
  if (day.dayKind === 'holiday') return 'holiday';
  if (day.dayKind === 'working' && day.absenceMinutes > 0) return 'absent';
  return day.dayKind === 'unscheduled' ? 'rest' : 'absent';
};

export interface TimeFacts {
  readonly workforce: Workforce;
  readonly days: readonly AttendanceDayView[];
  readonly exceptions: readonly AttendanceExceptionView[];
  readonly cut: boolean;
}

const LATE_EARLY = ['late_arrival', 'early_departure', 'missing_clock_out'] as const;

export const loadTime = async (request: ReportRequest, withDays: boolean): Promise<TimeFacts> => {
  const { from, to } = request;
  // The bulk export is the permission; asked for one day so the answer stays small.
  await must<unknown>(`/attendance/export?from=${from}&to=${from}`);
  const range = `fromDate=${from}&toDate=${to}`;
  const [workforce, days, ...exceptionLists] = await Promise.all([
    workforceFor(request, to),
    withDays
      ? allPages<AttendanceDayView>(`/attendance/days?${range}`, { pages: DAY_PAGES })
      : Promise.resolve({ items: [], cut: false }),
    ...LATE_EARLY.map((kind) =>
      allPages<AttendanceExceptionView>(`/attendance/exceptions?kind=${kind}&${range}`, {
        pages: DAY_PAGES,
      }),
    ),
  ]);
  const inScope = <T extends { readonly employmentId: string }>(rows: readonly T[]): T[] =>
    rows.filter((row) => employmentInScope(workforce, row.employmentId));
  const exceptions = exceptionLists.flatMap((list) => list?.items ?? []);
  return {
    workforce,
    days: inScope(days?.items ?? []),
    exceptions: inScope(exceptions).filter(
      (exception) => exception.state !== 'superseded' && exception.state !== 'waived',
    ),
    cut: workforce.cut || (days?.cut ?? false) || exceptionLists.some((list) => list?.cut === true),
  };
};

const key = (employmentId: string, date: string): string => `${employmentId}|${date}`;

const minutesBy = (
  exceptions: readonly AttendanceExceptionView[],
  kind: string,
): Map<string, number> => {
  const out = new Map<string, number>();
  for (const exception of exceptions) {
    if (exception.kind !== kind) continue;
    const at = key(exception.employmentId, exception.attendanceDate);
    out.set(at, (out.get(at) ?? 0) + (exception.minutes ?? 0));
  }
  return out;
};

const cutNote = (request: ReportRequest, cut: boolean): string[] =>
  cut ? [request.t('admin.reports.heading.cut')] : [];

// 5. Daily attendance ------------------------------------------------------------------------------

const dailyColumns = (t: Translate): Column[] => [
  { header: t('admin.reports.column.date'), kind: 'date' },
  ...personColumns(t),
  { header: t('admin.reports.column.dayType'), width: 12 },
  { header: t('admin.reports.column.status'), width: 14 },
  { header: t('admin.reports.column.firstIn'), width: 10 },
  { header: t('admin.reports.column.lastOut'), width: 10 },
  { header: t('admin.reports.column.hoursWorked'), kind: 'decimal' },
  { header: t('admin.reports.column.lateMinutes'), kind: 'integer' },
  { header: t('admin.reports.column.earlyMinutes'), kind: 'integer' },
  { header: t('admin.reports.column.overtimeHours'), kind: 'decimal' },
  { header: t('admin.reports.column.absenceHours'), kind: 'decimal' },
];

const numberOf = (workforce: Workforce, employmentId: string): string =>
  workforce.byEmployment.get(employmentId)?.number ?? employmentId;

export const timeHeading = (
  request: ReportRequest,
  facts: TimeFacts,
  title: string,
  notes: string[] = [],
): string[] => [
  ...headingOf(request, title, { workforce: facts.workforce, notes }),
  ...cutNote(request, facts.cut && !facts.workforce.cut),
];

export const dailyAttendance = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t } = request;
  const facts = await loadTime(request, true);
  const late = minutesBy(facts.exceptions, 'late_arrival');
  const early = minutesBy(facts.exceptions, 'early_departure');
  const dayRow = (day: AttendanceDayView): CellValue[] => {
    const at = key(day.employmentId, day.attendanceDate);
    return [
      day.attendanceDate,
      ...personCells(facts.workforce.byEmployment.get(day.employmentId), day.employmentId),
      codeLabel(t, 'dayKind', day.dayKind),
      t(`admin.reports.dayStatus.${statusOf(day)}`),
      clockTime(day.firstInAt, day.zone),
      clockTime(day.lastOutAt, day.zone),
      hours(day.workedMinutes),
      late.get(at),
      early.get(at),
      hours(day.overtimeCandidateMinutes),
      hours(day.absenceMinutes),
    ];
  };
  const rows = [...facts.days]
    .sort(
      (a, b) =>
        a.attendanceDate.localeCompare(b.attendanceDate) ||
        numberOf(facts.workforce, a.employmentId).localeCompare(
          numberOf(facts.workforce, b.employmentId),
        ),
    )
    .map(dayRow);
  return [
    {
      name: sheetTitle(t, 'days'),
      heading: timeHeading(request, facts, reportTitle(t, 'daily-attendance')),
      columns: dailyColumns(t),
      rows,
    },
  ];
};

// 6. Late arrivals and early leaving ---------------------------------------------------------------

interface LateTotal {
  readonly late: number;
  readonly lateMinutes: number;
  readonly early: number;
  readonly earlyMinutes: number;
}

const addLate = (held: LateTotal, exception: AttendanceExceptionView): LateTotal => {
  const minutes = exception.minutes ?? 0;
  return exception.kind === 'late_arrival'
    ? { ...held, late: held.late + 1, lateMinutes: held.lateMinutes + minutes }
    : { ...held, early: held.early + 1, earlyMinutes: held.earlyMinutes + minutes };
};

const lateTotals = (relevant: readonly AttendanceExceptionView[]): Map<string, LateTotal> => {
  const totals = new Map<string, LateTotal>();
  for (const exception of relevant) {
    const held = totals.get(exception.employmentId) ?? {
      late: 0,
      lateMinutes: 0,
      early: 0,
      earlyMinutes: 0,
    };
    totals.set(exception.employmentId, addLate(held, exception));
  }
  return totals;
};

const perPersonSheet = (
  request: ReportRequest,
  facts: TimeFacts,
  totals: Map<string, LateTotal>,
): Sheet => {
  const { t } = request;
  return {
    name: sheetTitle(t, 'perPerson'),
    heading: timeHeading(request, facts, subTitle(t, 'late-early', 'perPerson')),
    columns: [
      ...personColumns(t),
      { header: t('admin.reports.column.lateTimes'), kind: 'integer' },
      { header: t('admin.reports.column.lateMinutes'), kind: 'integer' },
      { header: t('admin.reports.column.earlyTimes'), kind: 'integer' },
      { header: t('admin.reports.column.earlyMinutes'), kind: 'integer' },
    ],
    rows: [...totals.entries()]
      .sort((a, b) => b[1].lateMinutes + b[1].earlyMinutes - (a[1].lateMinutes + a[1].earlyMinutes))
      .map(([id, total]) => [
        ...personCells(facts.workforce.byEmployment.get(id), id),
        total.late,
        total.lateMinutes,
        total.early,
        total.earlyMinutes,
      ]),
  };
};

const eachTimeSheet = (
  request: ReportRequest,
  facts: TimeFacts,
  relevant: readonly AttendanceExceptionView[],
): Sheet => {
  const { t } = request;
  return {
    name: sheetTitle(t, 'eachTime'),
    heading: timeHeading(request, facts, subTitle(t, 'late-early', 'eachTime')),
    columns: [
      { header: t('admin.reports.column.date'), kind: 'date' },
      ...personColumns(t),
      { header: t('admin.reports.column.what'), width: 18 },
      { header: t('admin.reports.column.minutes'), kind: 'integer' },
      { header: t('admin.reports.column.followUp'), width: 14 },
    ],
    rows: relevant.map((e) => [
      e.attendanceDate,
      ...personCells(facts.workforce.byEmployment.get(e.employmentId), e.employmentId),
      codeLabel(t, 'exception', e.kind),
      e.minutes,
      codeLabel(t, 'exceptionState', e.state),
    ]),
  };
};

export const lateEarly = async (request: ReportRequest): Promise<Sheet[]> => {
  const facts = await loadTime(request, false);
  const relevant = facts.exceptions
    .filter((e) => e.kind === 'late_arrival' || e.kind === 'early_departure')
    .sort(
      (a, b) =>
        a.attendanceDate.localeCompare(b.attendanceDate) ||
        a.employmentId.localeCompare(b.employmentId),
    );
  return [
    perPersonSheet(request, facts, lateTotals(relevant)),
    eachTimeSheet(request, facts, relevant),
  ];
};

// 7. Monthly attendance summary --------------------------------------------------------------------

/** The figures of one person's period, in the order of the summary's columns after the person. */
const MONTH_FIGURES = [
  ['workingDays', 'integer'],
  ['daysPresent', 'integer'],
  ['daysAbsent', 'integer'],
  ['daysOnLeave', 'integer'],
  ['restDaysWorked', 'integer'],
  ['hoursExpected', 'minutes'],
  ['hoursWorked', 'minutes'],
  ['overtimeHours', 'minutes'],
  ['absenceHours', 'minutes'],
  ['lateTimes', 'integer'],
  ['lateMinutes', 'integer'],
  ['earlyTimes', 'integer'],
  ['earlyMinutes', 'integer'],
  ['missingClockOut', 'integer'],
] as const;

type MonthFigure = (typeof MONTH_FIGURES)[number][0];
type PersonMonth = Record<MonthFigure, number>;

const emptyMonth = (): PersonMonth =>
  Object.fromEntries(MONTH_FIGURES.map(([name]) => [name, 0])) as PersonMonth;

const one = (when: boolean): number => (when ? 1 : 0);

const dayFigures = (day: AttendanceDayView): Partial<PersonMonth> => {
  const status = statusOf(day);
  const working = day.dayKind === 'working';
  return {
    workingDays: one(working),
    daysPresent: one(status === 'present'),
    daysAbsent: one(status === 'absent'),
    daysOnLeave: one(status === 'onLeave'),
    restDaysWorked: one(status === 'present' && !working),
    hoursExpected: day.expectedMinutes,
    hoursWorked: day.workedMinutes,
    overtimeHours: day.overtimeCandidateMinutes,
    absenceHours: day.absenceMinutes,
  };
};

const exceptionFigures = (exception: AttendanceExceptionView): Partial<PersonMonth> => {
  const minutes = exception.minutes ?? 0;
  if (exception.kind === 'late_arrival') return { lateTimes: 1, lateMinutes: minutes };
  if (exception.kind === 'early_departure') return { earlyTimes: 1, earlyMinutes: minutes };
  if (exception.kind === 'missing_clock_out') return { missingClockOut: 1 };
  return {};
};

const plus = (month: PersonMonth, figures: Partial<PersonMonth>): PersonMonth => {
  const out = { ...month };
  for (const [name] of MONTH_FIGURES) out[name] += figures[name] ?? 0;
  return out;
};

const monthsOf = (facts: TimeFacts): Map<string, PersonMonth> => {
  const people = new Map<string, PersonMonth>();
  const add = (id: string, figures: Partial<PersonMonth>): void => {
    people.set(id, plus(people.get(id) ?? emptyMonth(), figures));
  };
  for (const day of facts.days) add(day.employmentId, dayFigures(day));
  for (const exception of facts.exceptions)
    add(exception.employmentId, exceptionFigures(exception));
  return people;
};

const summaryColumns = (t: Translate): Column[] => [
  ...personColumns(t),
  ...MONTH_FIGURES.map(([name, kind]): Column => ({
    header: t(`admin.reports.column.${name}`),
    kind: kind === 'minutes' ? 'decimal' : 'integer',
  })),
];

const monthCells = (month: PersonMonth): CellValue[] =>
  MONTH_FIGURES.map(([name, kind]) => (kind === 'minutes' ? hours(month[name]) : month[name]));

export const attendanceSummary = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t } = request;
  const facts = await loadTime(request, true);
  const rows = [...monthsOf(facts).entries()]
    .sort((a, b) => numberOf(facts.workforce, a[0]).localeCompare(numberOf(facts.workforce, b[0])))
    .map(([id, month]): CellValue[] => [
      ...personCells(facts.workforce.byEmployment.get(id), id),
      ...monthCells(month),
    ]);
  return [
    {
      name: sheetTitle(t, 'summary'),
      heading: timeHeading(request, facts, reportTitle(t, 'attendance-summary'), [
        t('admin.reports.heading.overtimeNote'),
      ]),
      columns: summaryColumns(t),
      rows,
    },
  ];
};
