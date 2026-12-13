import type { AttendanceDayView, AttendanceExceptionView } from '@work/attendance/contracts';

import type { ClaimView } from '../leave/claim-values';
import { reasonText } from '../attendance/exact';
import {
  civil,
  codeLabel,
  hours,
  personCells,
  personColumns,
  reportTitle,
  sheetTitle,
  subTitle,
} from './cells';
import type { ReportRequest } from './request';
import { allPages, employmentInScope, may, type Workforce } from './sources';
import { loadTime, statusOf, timeHeading, type TimeFacts } from './time-reports';
import type { CellValue, Sheet } from './xlsx';

/**
 * Three attendance reports the leading HR systems give most often (owner pick, 13 Dec 2026):
 * absence, overtime, and missed punches with the fixes asked for them.
 *
 * Built from the same calculated days, exceptions and corrections the Attendance screens show,
 * read with the reader's own sign-in. Nothing here works out pay.
 */

const numberOf = (workforce: Workforce, employmentId: string): string =>
  workforce.byEmployment.get(employmentId)?.number ?? employmentId;

const byDateThenPerson =
  (workforce: Workforce) =>
  <T extends { readonly employmentId: string }>(dateOf: (row: T) => string) =>
  (a: T, b: T): number =>
    dateOf(a).localeCompare(dateOf(b)) ||
    numberOf(workforce, a.employmentId).localeCompare(numberOf(workforce, b.employmentId));

const who = (facts: TimeFacts, employmentId: string): string[] =>
  personCells(facts.workforce.byEmployment.get(employmentId), employmentId);

/** Adds `values` to the running totals of one person. */
const addTo = (totals: Map<string, number[]>, employmentId: string, values: number[]): void => {
  const held = totals.get(employmentId) ?? values.map(() => 0);
  totals.set(
    employmentId,
    held.map((value, index) => value + (values[index] ?? 0)),
  );
};

const byPersonRows = (
  facts: TimeFacts,
  totals: ReadonlyMap<string, readonly number[]>,
  cell: (values: readonly number[]) => CellValue[],
): CellValue[][] =>
  [...totals.entries()]
    .sort((a, b) => numberOf(facts.workforce, a[0]).localeCompare(numberOf(facts.workforce, b[0])))
    .map(([id, values]) => [...who(facts, id), ...cell(values)]);

// Absence: days nobody came, and unpaid time ------------------------------------------------------

const isAbsent = (day: AttendanceDayView): boolean =>
  statusOf(day) === 'absent' || day.unpaidMinutes > 0;

const absenceRow = (request: ReportRequest, facts: TimeFacts, day: AttendanceDayView) => [
  day.attendanceDate,
  ...who(facts, day.employmentId),
  request.t(
    statusOf(day) === 'absent' ? 'admin.reports.value.noShow' : 'admin.reports.value.unpaidTime',
  ),
  hours(day.absenceMinutes),
  hours(day.unpaidMinutes),
];

export const absence = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t } = request;
  const facts = await loadTime(request, true);
  const days = facts.days
    .filter(isAbsent)
    .sort(byDateThenPerson(facts.workforce)((d) => d.attendanceDate));
  const totals = new Map<string, number[]>();
  for (const day of days) {
    addTo(totals, day.employmentId, [
      statusOf(day) === 'absent' ? 1 : 0,
      day.absenceMinutes,
      day.unpaidMinutes,
    ]);
  }
  return [
    {
      name: sheetTitle(t, 'perPerson'),
      heading: timeHeading(request, facts, reportTitle(t, 'absence')),
      columns: [
        ...personColumns(t),
        { header: t('admin.reports.column.noShowDays'), kind: 'integer' },
        { header: t('admin.reports.column.absenceHours'), kind: 'decimal' },
        { header: t('admin.reports.column.unpaidHours'), kind: 'decimal' },
      ],
      rows: byPersonRows(facts, totals, ([count = 0, absent = 0, unpaid = 0]) => [
        count,
        hours(absent),
        hours(unpaid),
      ]),
    },
    {
      name: sheetTitle(t, 'days'),
      heading: timeHeading(request, facts, subTitle(t, 'absence', 'days')),
      columns: [
        { header: t('admin.reports.column.date'), kind: 'date' },
        ...personColumns(t),
        { header: t('admin.reports.column.what'), width: 16 },
        { header: t('admin.reports.column.absenceHours'), kind: 'decimal' },
        { header: t('admin.reports.column.unpaidHours'), kind: 'decimal' },
      ],
      rows: days.map((day) => absenceRow(request, facts, day)),
    },
  ];
};

// Overtime: worked beyond the shift, and what was claimed -----------------------------------------

const overtimeClaims = async (
  request: ReportRequest,
  facts: TimeFacts,
): Promise<readonly ClaimView[] | undefined> => {
  const claims = await may<readonly ClaimView[]>('/leave/claims');
  return claims?.filter(
    (c) =>
      c.kind === 'overtime' &&
      c.workDate >= request.from &&
      c.workDate <= request.to &&
      employmentInScope(facts.workforce, c.employmentId),
  );
};

const overtimeTotals = (
  days: readonly AttendanceDayView[],
  claims: readonly ClaimView[],
): Map<string, number[]> => {
  const totals = new Map<string, number[]>();
  for (const day of days) addTo(totals, day.employmentId, [1, day.overtimeCandidateMinutes, 0, 0]);
  for (const claim of claims) {
    const minutes = claim.minutes ?? 0;
    if (claim.state === 'approved') addTo(totals, claim.employmentId, [0, 0, minutes, 0]);
    if (claim.state === 'pending_approval') addTo(totals, claim.employmentId, [0, 0, 0, minutes]);
  }
  return totals;
};

export const overtime = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t } = request;
  const facts = await loadTime(request, true);
  const days = facts.days
    .filter((day) => day.overtimeCandidateMinutes > 0)
    .sort(byDateThenPerson(facts.workforce)((d) => d.attendanceDate));
  const claims = await overtimeClaims(request, facts);
  const notes = [
    t('admin.reports.heading.overtimeNote'),
    ...(claims === undefined ? [t('admin.reports.heading.notReadable')] : []),
  ];
  return [
    {
      name: sheetTitle(t, 'perPerson'),
      heading: timeHeading(request, facts, reportTitle(t, 'overtime'), notes),
      columns: [
        ...personColumns(t),
        { header: t('admin.reports.column.overtimeDays'), kind: 'integer' },
        { header: t('admin.reports.column.overtimeHours'), kind: 'decimal' },
        { header: t('admin.reports.column.approvedHours'), kind: 'decimal' },
        { header: t('admin.reports.column.waitingHours'), kind: 'decimal' },
      ],
      rows: byPersonRows(
        facts,
        overtimeTotals(days, claims ?? []),
        ([count = 0, worked = 0, approved = 0, waiting = 0]) => [
          count,
          hours(worked),
          hours(approved),
          hours(waiting),
        ],
      ),
    },
    {
      name: sheetTitle(t, 'days'),
      heading: timeHeading(request, facts, subTitle(t, 'overtime', 'days'), notes),
      columns: [
        { header: t('admin.reports.column.date'), kind: 'date' },
        ...personColumns(t),
        { header: t('admin.reports.column.dayType'), width: 12 },
        { header: t('admin.reports.column.hoursWorked'), kind: 'decimal' },
        { header: t('admin.reports.column.overtimeHours'), kind: 'decimal' },
      ],
      rows: days.map((day) => [
        day.attendanceDate,
        ...who(facts, day.employmentId),
        codeLabel(t, 'dayKind', day.dayKind),
        hours(day.workedMinutes),
        hours(day.overtimeCandidateMinutes),
      ]),
    },
  ];
};

// Missed punches and the fixes asked for them -----------------------------------------------------

interface CorrectionRow {
  readonly correctionId: string;
  readonly employmentId: string;
  readonly attendanceDate: string;
  readonly kind: string;
  readonly state: string;
  readonly reasonCode: string;
  readonly requestedAt: string;
  readonly decidedAt?: string;
}

const MISSED = ['missing_clock_in', 'missing_clock_out'] as const;

const loadMissed = async (request: ReportRequest, facts: TimeFacts) => {
  const range = `fromDate=${request.from}&toDate=${request.to}`;
  const [corrections, ...lists] = await Promise.all([
    allPages<CorrectionRow>('/attendance/corrections', { pages: 50, required: false }),
    ...MISSED.map((kind) =>
      allPages<AttendanceExceptionView>(`/attendance/exceptions?kind=${kind}&${range}`, {
        pages: 100,
      }),
    ),
  ]);
  const inRange = <T extends { readonly employmentId: string; readonly attendanceDate: string }>(
    rows: readonly T[],
  ): T[] =>
    rows.filter(
      (row) =>
        row.attendanceDate >= request.from &&
        row.attendanceDate <= request.to &&
        employmentInScope(facts.workforce, row.employmentId),
    );
  return {
    missed: inRange(lists.flatMap((list) => list?.items ?? [])).filter(
      (e) => e.state !== 'superseded',
    ),
    corrections: corrections === undefined ? undefined : inRange(corrections.items),
    cut: lists.some((list) => list?.cut === true) || corrections?.cut === true,
  };
};

const fixOf = (
  corrections: readonly CorrectionRow[],
  e: AttendanceExceptionView,
): CorrectionRow | undefined =>
  corrections.find(
    (c) => c.employmentId === e.employmentId && c.attendanceDate === e.attendanceDate,
  );

export const missedPunches = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t } = request;
  const facts = await loadTime(request, false);
  const found = await loadMissed(request, facts);
  const sorted = byDateThenPerson(facts.workforce);
  const notes = [
    ...(found.corrections === undefined ? [t('admin.reports.heading.notReadable')] : []),
    ...(found.cut ? [t('admin.reports.heading.cut')] : []),
  ];
  const corrections = [...(found.corrections ?? [])].sort(sorted((c) => c.attendanceDate));
  return [
    {
      name: sheetTitle(t, 'missedPunches'),
      heading: timeHeading(request, facts, reportTitle(t, 'missed-punches'), notes),
      columns: [
        { header: t('admin.reports.column.date'), kind: 'date' },
        ...personColumns(t),
        { header: t('admin.reports.column.what'), width: 18 },
        { header: t('admin.reports.column.followUp'), width: 14 },
        { header: t('admin.reports.column.fixAsked'), width: 16 },
      ],
      rows: [...found.missed].sort(sorted((e) => e.attendanceDate)).map((e) => {
        const fix = fixOf(corrections, e);
        return [
          e.attendanceDate,
          ...who(facts, e.employmentId),
          codeLabel(t, 'exception', e.kind),
          codeLabel(t, 'exceptionState', e.state),
          fix === undefined ? undefined : codeLabel(t, 'correctionState', fix.state),
        ];
      }),
    },
    {
      name: sheetTitle(t, 'corrections'),
      heading: timeHeading(request, facts, subTitle(t, 'missed-punches', 'corrections'), notes),
      columns: [
        { header: t('admin.reports.column.date'), kind: 'date' },
        ...personColumns(t),
        { header: t('admin.reports.column.changeType'), width: 18 },
        { header: t('admin.reports.column.reason'), width: 24 },
        { header: t('admin.reports.column.status'), width: 14 },
        { header: t('admin.reports.column.requestedOn'), kind: 'date' },
        { header: t('admin.reports.column.decidedOn'), kind: 'date' },
      ],
      rows: corrections.map((c) => [
        c.attendanceDate,
        ...who(facts, c.employmentId),
        codeLabel(t, 'correctionKind', c.kind),
        reasonText(t, c.reasonCode),
        codeLabel(t, 'correctionState', c.state),
        civil(c.requestedAt),
        civil(c.decidedAt),
      ]),
    },
  ];
};
