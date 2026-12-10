import type { ReactNode } from 'react';
import type { AttendanceDayView } from '@work/attendance/contracts';

import { apiRead } from '../shell/api-request';
import type { JobPerson } from '../shell/choices';
import { positionOf, type PagePosition } from '../shell/page-numbers';

import { minutes } from './exact';
import { Isolated, type AttendanceProps } from './frame';
import type { Language } from './locale';
import { PersonCell } from './overview-people';
import { dayHref } from './register';
import {
  Choose,
  DateRange,
  FilterRow,
  filtersFrom,
  Head,
  ListPanel,
  pageNumberOf,
  personOptions,
  Pill,
  RowActions,
  viewHref,
  type Parameter,
  type PillTone,
} from './view-frame';

/**
 * Attendance > Days (owner mockup, 10 Dec 2026): each person's calculated day, filtered by dates,
 * person, state and kind of day, ten a page with page numbers, and the day report as Excel for the
 * same dates.
 *
 * The weekday is worked out from the date (the mockup called 10 Dec 2026, a Thursday, Wednesday).
 * The mockup's tick boxes and "Calculation 10/12" are left out: there is nothing to do to several
 * days at once, and the calculation's version means nothing to HR; a day waiting for
 * recalculation says so instead.
 */

const SIZE = 10;
const FILTERS = ['fromDate', 'toDate', 'employmentId', 'state', 'dayKind'] as const;
const STATES = ['pending', 'calculated', 'under_review', 'approved', 'locked'] as const;
const KINDS = ['working', 'rest', 'holiday', 'unscheduled'] as const;

const STATE_TONE: Readonly<Record<string, PillTone>> = {
  pending: 'amber',
  calculated: 'lavender',
  under_review: 'amber',
  approved: 'green',
  locked: 'muted',
};

const LEAVE_TONE: Readonly<Record<string, PillTone>> = { applied: 'rose', unknown: 'amber' };

interface Paged<TItem> {
  readonly items: readonly TItem[];
  readonly total: number;
}

export interface DaysList {
  readonly filters: Readonly<Record<string, string>>;
  readonly items: readonly AttendanceDayView[] | undefined;
  readonly position: PagePosition | undefined;
}

/** Days of the chosen dates; today when none were chosen. */
export const loadDaysList = async (parameter: Parameter, today: string): Promise<DaysList> => {
  const chosen = filtersFrom(parameter, FILTERS);
  const filters = { fromDate: chosen['toDate'] ?? today, toDate: today, ...chosen };
  const page = pageNumberOf(parameter('page'));
  const query = new URLSearchParams({ ...filters, page: String(page), size: String(SIZE) });
  const found = await apiRead<Paged<AttendanceDayView>>(`/attendance/days?${query.toString()}`);
  return {
    filters,
    items: found?.items,
    position: found === undefined ? undefined : positionOf(page, SIZE, found.total),
  };
};

/** The weekday of a civil date, in the reader's language. */
export const weekdayOf = (date: string, language: Language): string =>
  new Intl.DateTimeFormat(language === 'ar' ? 'ar-JO' : 'en-GB', {
    weekday: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));

const DayFilters = ({
  t,
  language,
  jobs,
  filters,
}: AttendanceProps & {
  readonly language: Language;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly filters: Readonly<Record<string, string>>;
}): ReactNode => (
  <FilterRow
    t={t}
    view="days"
    language={language}
    excel={`/reports/daily-attendance?from=${filters['fromDate'] ?? ''}&to=${filters['toDate'] ?? ''}&lang=${language}`}
  >
    <DateRange t={t} from={filters['fromDate']} to={filters['toDate']} />
    <Choose
      t={t}
      name="employmentId"
      label={t('admin.attendanceList.employee')}
      value={filters['employmentId']}
      icon="users"
      options={personOptions(jobs)}
    />
    <Choose
      t={t}
      name="state"
      label={t('admin.attendanceList.column.state')}
      value={filters['state']}
      icon="tag"
      options={STATES.map((value) => ({ value, label: t(`attendance.day.${value}`) }))}
    />
    <Choose
      t={t}
      name="dayKind"
      label={t('admin.attendanceList.dayKind')}
      value={filters['dayKind']}
      icon="calendar"
      options={KINDS.map((value) => ({ value, label: t(`attendance.dayKind.${value}`) }))}
    />
  </FilterRow>
);

const DayRow = ({
  t,
  language,
  jobs,
  day,
}: AttendanceProps & {
  readonly language: Language;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly day: AttendanceDayView;
}): ReactNode => {
  const job = jobs.get(day.employmentId);
  const open = dayHref(day.employmentId, day.attendanceDate, language);
  const stale = day.inputsChangedAt !== undefined;
  return (
    <tr className="border-t border-border align-middle">
      <td className="px-3 py-3">
        <PersonCell job={job} employmentId={day.employmentId} />
      </td>
      <td className="px-3 py-3 whitespace-nowrap">
        <Isolated>{day.attendanceDate}</Isolated>
      </td>
      <td className="px-3 py-3 whitespace-nowrap">{weekdayOf(day.attendanceDate, language)}</td>
      <td className="px-3 py-3">
        {stale ? (
          <Pill tone="amber">{t('attendance.label.awaitingRecalculation')}</Pill>
        ) : (
          <Pill tone={STATE_TONE[day.state] ?? 'muted'}>{t(`attendance.day.${day.state}`)}</Pill>
        )}
      </td>
      <td className="px-3 py-3 whitespace-nowrap">{minutes(t, day.expectedMinutes)}</td>
      <td className="px-3 py-3 whitespace-nowrap">{minutes(t, day.workedMinutes)}</td>
      <td className="px-3 py-3 whitespace-nowrap">{minutes(t, day.overtimeCandidateMinutes)}</td>
      <td className="px-3 py-3">
        {day.leaveState === 'none' ? (
          <span className="text-muted-foreground">{t('attendance.leave.none')}</span>
        ) : (
          <Pill tone={LEAVE_TONE[day.leaveState] ?? 'muted'}>
            {t(`attendance.leave.${day.leaveState}`)}
          </Pill>
        )}
      </td>
      <RowActions
        href={open}
        label={t('admin.attendanceList.view')}
        strong={false}
        menuLabel={`${t('admin.attendanceList.actions')}: ${job?.name ?? job?.number ?? ''}`}
        links={[
          { href: open, label: t('admin.attendanceOverview.open') },
          {
            href: viewHref('exceptions', language, { employmentId: day.employmentId }, 1),
            label: t('admin.attendanceList.theirExceptions'),
          },
        ]}
      />
    </tr>
  );
};

const COLUMNS = [
  'employee',
  'date',
  'weekday',
  'state',
  'expected',
  'worked',
  'overtime',
  'leave',
] as const;

export const DaysView = ({
  t,
  language,
  jobs,
  list,
}: AttendanceProps & {
  readonly language: Language;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly list: DaysList;
}): ReactNode => (
  <>
    <DayFilters t={t} language={language} jobs={jobs} filters={list.filters} />
    <ListPanel
      t={t}
      language={language}
      position={list.position}
      href={(page) => viewHref('days', language, list.filters, page)}
      empty={
        list.items === undefined
          ? t('admin.attendanceOverview.listUnavailable')
          : list.items.length === 0
            ? t('attendance.label.noDays')
            : undefined
      }
    >
      <table className="w-full min-w-[56rem] border-collapse text-sm">
        <Head
          labels={[...COLUMNS.map((column) => t(`admin.attendanceList.column.${column}`)), '']}
        />
        <tbody>
          {(list.items ?? []).map((day) => (
            <DayRow key={day.attendanceDayId} t={t} language={language} jobs={jobs} day={day} />
          ))}
        </tbody>
      </table>
    </ListPanel>
  </>
);
