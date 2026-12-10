import type { ReactNode } from 'react';
import { Stack } from '@munaxa/ui';

import type { JobPerson } from '../shell/choices';

import type { AttendanceRegister } from './api';
import { ImportsSection, RosterSection, SchedulesSection, ShiftsSection } from './configuration';
import { CorrectionsView, loadCorrectionsList, type CorrectionsList } from './corrections-view';
import { DaysView, loadDaysList, type DaysList } from './days-view';
import { ExceptionsView, loadExceptionsList, type ExceptionsList } from './exceptions-view';
import type { Language, Translate } from './locale';
import { loadOverviewExtras, OverviewView, type OverviewExtras } from './overview-view';
import { SummaryTiles, type Parameter } from './view-frame';
import { RecalculationNotice, ViewTabs, type View } from './workspace';

/**
 * What each Attendance view reads and shows, under the one header and the one row of tabs every
 * view shares (owner, 10 Dec 2026: "all button pages under attendance should be unified"). Every
 * view but the Overview opens with the same tiles; each list has the same filter row, table and
 * page numbers.
 */

export type ViewData =
  | { readonly view: 'overview'; readonly extras: OverviewExtras }
  | { readonly view: 'exceptions'; readonly list: ExceptionsList }
  | { readonly view: 'days'; readonly list: DaysList }
  | { readonly view: 'corrections'; readonly list: CorrectionsList }
  | { readonly view: 'setup' };

export const loadView = async (
  view: View,
  {
    date,
    today,
    parameter,
    jobs,
    language,
  }: {
    readonly date: string;
    readonly today: string;
    readonly parameter: Parameter;
    readonly jobs: ReadonlyMap<string, JobPerson>;
    readonly language: Language;
  },
): Promise<ViewData> => {
  switch (view) {
    case 'overview':
      return { view, extras: await loadOverviewExtras(date, parameter) };
    case 'exceptions':
      return { view, list: await loadExceptionsList(parameter) };
    case 'days':
      return { view, list: await loadDaysList(parameter, today) };
    case 'corrections':
      return { view, list: await loadCorrectionsList(parameter, jobs, language) };
    default:
      return { view: 'setup' };
  }
};

/** Shifts and rosters: the rota and the definitions people are measured against. */
const SetupView = ({
  t,
  language,
  register,
  jobs,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly register: AttendanceRegister;
  readonly jobs: ReadonlyMap<string, JobPerson>;
}): ReactNode => (
  <Stack gap={8}>
    <RosterSection
      t={t}
      language={language}
      jobs={jobs}
      roster={register.roster}
      shifts={register.shifts}
    />
    <ShiftsSection t={t} language={language} shifts={register.shifts} />
    <SchedulesSection t={t} language={language} schedules={register.schedules} />
    <ImportsSection t={t} language={language} imports={register.imports} />
  </Stack>
);

const OneView = ({
  t,
  language,
  data,
  register,
  jobs,
  date,
  today,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly data: ViewData;
  readonly register: AttendanceRegister;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly date: string;
  readonly today: string;
}): ReactNode => {
  switch (data.view) {
    case 'overview':
      return (
        <OverviewView {...{ t, language, register, jobs, date, today }} extras={data.extras} />
      );
    case 'exceptions':
      return <ExceptionsView t={t} language={language} jobs={jobs} list={data.list} />;
    case 'days':
      return <DaysView t={t} language={language} jobs={jobs} list={data.list} />;
    case 'corrections':
      return <CorrectionsView t={t} language={language} jobs={jobs} list={data.list} />;
    default:
      return <SetupView t={t} language={language} register={register} jobs={jobs} />;
  }
};

/** The tabs, the recalculation notice, the tiles and the open view. */
export const AttendanceBody = ({
  t,
  language,
  data,
  register,
  jobs,
  date,
  today,
  workSites,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly data: ViewData;
  readonly register: AttendanceRegister;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly date: string;
  readonly today: string;
  readonly workSites: boolean;
}): ReactNode => (
  <>
    <ViewTabs t={t} language={language} current={data.view} workSites={workSites} />
    <RecalculationNotice t={t} awaiting={register.dashboard?.awaitingRecalculation} action={null} />
    {data.view === 'overview' ? null : (
      <SummaryTiles t={t} language={language} dashboard={register.dashboard} today={today} />
    )}
    <OneView {...{ t, language, data, register, jobs, date, today }} />
  </>
);
