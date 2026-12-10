import type { ReactNode } from 'react';
import type { ImportBatchView, RosterEntryView } from '@work/attendance/contracts';

import type { JobPerson } from '../shell/choices';
import { UiIcon } from '../shell/ui-icons';

import type { AttendanceRegister } from './api';
import { count, day, instant } from './exact';
import { Isolated, shiftNamesOf, type AttendanceProps } from './frame';
import { importPunches, importRota } from './import-actions';
import type { Language } from './locale';
import { PersonCell } from './overview-people';
import {
  pageOf,
  recentImports,
  rosterShown,
  setupHref,
  type SetupList,
  type SetupRights,
} from './setup-data';
import {
  Choose,
  FilterRow,
  Head,
  ListPanel,
  personOptions,
  Pill,
  type PillTone,
} from './view-frame';

/**
 * The Rota part of Shifts and rota: who works which shift on which day over the last 30 days, and
 * the two imports (owner pick 10 Dec 2026, "Both"): clock-ins and rota days, each from an Excel
 * template HR downloads, fills and brings back. The latest imports are listed under them with what
 * each one saved.
 */

const ROSTER_TONE: Readonly<Record<string, PillTone>> = {
  shift: 'green',
  rest: 'muted',
  holiday: 'lavender',
  off_site: 'sky',
};

const RotaFilters = ({
  t,
  language,
  jobs,
  filters,
}: AttendanceProps & {
  readonly language: Language;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly filters: Readonly<Record<string, string>>;
}): ReactNode => (
  <FilterRow t={t} view="setup" language={language}>
    <input type="hidden" name="part" value="rota" />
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
      name="rosterKind"
      label={t('admin.attendanceList.dayKind')}
      value={filters['rosterKind']}
      icon="layers"
      options={Object.keys(ROSTER_TONE).map((value) => ({
        value,
        label: t(`attendance.roster.${value}`),
      }))}
    />
  </FilterRow>
);

const RosterRow = ({
  t,
  entry,
  jobs,
  names,
}: AttendanceProps & {
  readonly entry: RosterEntryView;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly names: ReadonlyMap<string, string>;
}): ReactNode => (
  <tr className="border-b border-border last:border-0">
    <td className="px-3 py-3 whitespace-nowrap tabular-nums">
      <Isolated>{day(entry.onDate)}</Isolated>
    </td>
    <td className="px-3 py-3">
      <PersonCell job={jobs.get(entry.employmentId)} employmentId={entry.employmentId} />
    </td>
    <td className="px-3 py-3">
      <Pill tone={ROSTER_TONE[entry.kind] ?? 'muted'}>{t(`attendance.roster.${entry.kind}`)}</Pill>
    </td>
    <td className="px-3 py-3">
      {entry.shiftId === undefined ? '—' : (names.get(entry.shiftId) ?? '—')}
    </td>
  </tr>
);

const RosterTable = ({
  t,
  language,
  register,
  jobs,
  list,
}: AttendanceProps & {
  readonly language: Language;
  readonly register: AttendanceRegister;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly list: SetupList;
}): ReactNode => {
  const shown = pageOf(rosterShown(register.roster ?? [], list.filters), list.page);
  const names = shiftNamesOf(register.shifts, language);
  const empty =
    register.roster === undefined
      ? t('admin.attendanceSetup.unavailable')
      : shown.rows.length === 0
        ? t(
            register.roster.length === 0
              ? 'attendance.label.noRoster'
              : 'admin.attendanceSetup.noMatch',
          )
        : undefined;
  return (
    <ListPanel
      t={t}
      language={language}
      position={shown.position}
      href={(page) => setupHref(language, 'rota', list.filters, page)}
      empty={empty}
    >
      <table className="w-full text-sm">
        <Head
          labels={[
            t('attendance.label.date'),
            t('admin.attendanceList.column.employee'),
            t('admin.attendanceList.dayKind'),
            t('attendance.label.shift'),
          ]}
        />
        <tbody>
          {shown.rows.map((entry) => (
            <RosterRow key={entry.rosterEntryId} t={t} entry={entry} jobs={jobs} names={names} />
          ))}
        </tbody>
      </table>
    </ListPanel>
  );
};

/** One import: what it takes, the template to fill, and the file to bring back. */
const ImportCard = ({
  t,
  language,
  kind,
}: AttendanceProps & {
  readonly language: Language;
  readonly kind: 'punches' | 'rota';
}): ReactNode => (
  <section className="work-panel flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
    <div className="flex items-start gap-3">
      <span
        aria-hidden="true"
        className="work-tone-sky grid size-10 shrink-0 place-items-center rounded-xl text-[var(--work-ink)]"
      >
        <UiIcon name={kind === 'punches' ? 'fingerprint' : 'calendarClock'} size={20} />
      </span>
      <div className="flex flex-col gap-1">
        <h3 className="font-display text-base font-semibold">
          {t(`admin.attendanceImport.${kind}.title`)}
        </h3>
        <p className="text-sm text-muted-foreground">{t(`admin.attendanceImport.${kind}.lead`)}</p>
      </div>
    </div>
    <a
      href={`/attendance/templates/${kind}?lang=${language}`}
      className="inline-flex h-10 w-fit items-center gap-2 rounded-lg border border-primary/40 px-4 text-sm font-semibold text-primary hover:bg-primary/5"
    >
      <UiIcon name="download" size={18} />
      {t('admin.attendanceImport.downloadTemplate')}
    </a>
    <form
      action={kind === 'punches' ? importPunches : importRota}
      className="flex flex-wrap items-center gap-3"
    >
      <input type="hidden" name="back" value={setupHref(language, 'rota', {}, 1)} />
      <input type="hidden" name="lang" value={language} />
      <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
        <span className="font-medium">{t('admin.attendanceImport.file')}</span>
        <input
          type="file"
          name="file"
          required
          accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
          className="text-sm file:me-3 file:rounded-lg file:border-0 file:bg-muted file:px-3 file:py-2 file:text-sm file:font-semibold"
        />
      </label>
      <button
        type="submit"
        className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
      >
        {t('admin.attendanceImport.import')}
      </button>
    </form>
  </section>
);

const ImportHistory = ({
  t,
  language,
  imports,
}: AttendanceProps & {
  readonly language: Language;
  readonly imports: readonly ImportBatchView[];
}): ReactNode => (
  <section className="work-panel flex flex-col gap-3 rounded-2xl border border-border bg-card p-5">
    <h3 className="font-display text-base font-semibold">{t('admin.attendanceImport.recent')}</h3>
    {imports.length === 0 ? (
      <p className="text-sm text-muted-foreground">{t('attendance.label.noImports')}</p>
    ) : (
      <ul className="flex flex-col divide-y divide-border text-sm">
        {imports.map((batch) => (
          <li
            key={batch.batchId}
            className="flex flex-wrap items-center justify-between gap-2 py-2"
          >
            <Isolated>{instant(batch.submittedAt, language)}</Isolated>
            <span className="text-muted-foreground">
              {t('admin.attendanceImport.batchCounts')
                .replace('{created}', count(batch.rowsCreated))
                .replace('{skipped}', count(batch.rowsSkipped))
                .replace('{failed}', count(batch.rowsFailed))}
            </span>
          </li>
        ))}
      </ul>
    )}
  </section>
);

export const RotaPart = ({
  t,
  language,
  register,
  jobs,
  list,
  rights,
}: AttendanceProps & {
  readonly language: Language;
  readonly register: AttendanceRegister;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly list: SetupList;
  readonly rights: SetupRights;
}): ReactNode => (
  <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
    <div className="flex min-w-0 flex-col gap-4">
      <RotaFilters t={t} language={language} jobs={jobs} filters={list.filters} />
      <RosterTable {...{ t, language, register, jobs, list }} />
    </div>
    <div id="import" className="flex flex-col gap-4">
      {rights.roster ? <ImportCard t={t} language={language} kind="rota" /> : null}
      {rights.import ? <ImportCard t={t} language={language} kind="punches" /> : null}
      {register.imports === undefined ? null : (
        <ImportHistory t={t} language={language} imports={recentImports(register.imports)} />
      )}
    </div>
  </div>
);
