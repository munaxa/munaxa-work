import type { ReactNode } from 'react';

import { ClaimsPanel, loadClaims, TIME_CLAIMS, type ClaimsData } from '../leave/claims-panel';
import type { JobPerson } from '../shell/choices';
import { holds, type SessionProfile } from '../shell/session-profile';

import type { AttendanceRegister } from './api';
import { CorrectionsView, loadCorrectionsList, type CorrectionsList } from './corrections-view';
import { DaysView, loadDaysList, type DaysList } from './days-view';
import { FingerprintDevices } from './fingerprint-devices';
import type { Language, Translate } from './locale';
import { loadOverviewExtras, OverviewView, type OverviewExtras } from './overview-view';
import { loadSetupList, type SetupList, type SetupRights } from './setup-data';
import { ShiftsView } from './shifts-view';
import { loadToFix, ToFixView, type ToFixList } from './to-fix-view';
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
  | { readonly view: 'exceptions'; readonly list: ToFixList }
  | { readonly view: 'days'; readonly list: DaysList }
  | { readonly view: 'corrections'; readonly list: CorrectionsList }
  | { readonly view: 'setup'; readonly list: SetupList }
  | { readonly view: 'overtime'; readonly claims: ClaimsData }
  | { readonly view: 'devices' };

export const loadView = async (
  view: View,
  {
    date,
    today,
    parameter,
    jobs,
    language,
    profile,
  }: {
    readonly profile: SessionProfile | undefined;
    readonly date: string;
    readonly today: string;
    readonly parameter: Parameter;
    readonly jobs: ReadonlyMap<string, JobPerson>;
    readonly language: Language;
  },
): Promise<ViewData> => {
  switch (view) {
    case 'overview':
      return { view, extras: await loadOverviewExtras(date, today, parameter) };
    case 'exceptions':
      return { view, list: await loadToFix(parameter, profile) };
    case 'days':
      return { view, list: await loadDaysList(parameter, today) };
    case 'corrections':
      return { view, list: await loadCorrectionsList(parameter, jobs, language) };
    case 'overtime':
      return { view, claims: await loadClaims(profile, language) };
    case 'devices':
      // The view reads its own data: it is the only one with a write form of its own per row.
      return { view };
    default:
      return { view: 'setup', list: loadSetupList(parameter) };
  }
};

/** Overtime and work from home: the claims, with the claim types in Settings. */
const OvertimeView = ({
  t,
  language,
  profile,
  claims,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly profile: SessionProfile | undefined;
  readonly claims: Parameters<typeof ClaimsPanel>[0]['data'];
}): ReactNode => (
  <ClaimsPanel
    {...{ t, language, profile }}
    back={`/attendance?view=overtime&lang=${language}`}
    kinds={TIME_CLAIMS}
    data={claims}
    show="work"
    typesHref={`/payroll/expenses?view=types&lang=${language}`}
  />
);

const OneView = ({
  t,
  language,
  data,
  register,
  jobs,
  date,
  today,
  rights,
  profile,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly data: ViewData;
  readonly register: AttendanceRegister;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly date: string;
  readonly today: string;
  readonly rights: SetupRights;
  readonly profile: SessionProfile | undefined;
}): ReactNode => {
  switch (data.view) {
    case 'overview':
      return (
        <OverviewView {...{ t, language, register, jobs, date, today }} extras={data.extras} />
      );
    case 'exceptions':
      return (
        <ToFixView
          {...{ t, language, jobs }}
          list={data.list}
          canFix={holds(profile, 'attendance.correct.direct')}
        />
      );
    case 'days':
      return <DaysView t={t} language={language} jobs={jobs} list={data.list} />;
    case 'corrections':
      return (
        <CorrectionsView
          {...{ t, language, jobs }}
          list={data.list}
          canDecide={rights.decideCorrections}
        />
      );
    case 'overtime':
      return <OvertimeView {...{ t, language, profile }} claims={data.claims} />;
    case 'devices':
      return <FingerprintDevices t={t} language={language} profile={profile} />;
    default:
      return <ShiftsView {...{ t, language, register, jobs, rights }} list={data.list} />;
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
  rights,
  profile,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly data: ViewData;
  readonly register: AttendanceRegister;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly date: string;
  readonly today: string;
  readonly rights: SetupRights;
  readonly profile: SessionProfile | undefined;
}): ReactNode => (
  <>
    {data.view === 'devices' ? (
      <h2 className="font-display text-2xl font-bold">{t('admin.attendanceView.view.devices')}</h2>
    ) : (
      <ViewTabs t={t} language={language} current={data.view} />
    )}
    <RecalculationNotice t={t} awaiting={register.dashboard?.awaitingRecalculation} action={null} />
    {data.view === 'overview' || data.view === 'setup' || data.view === 'devices' ? null : (
      <SummaryTiles t={t} language={language} dashboard={register.dashboard} today={today} />
    )}
    <OneView {...{ t, language, data, register, jobs, date, today, rights, profile }} />
  </>
);
