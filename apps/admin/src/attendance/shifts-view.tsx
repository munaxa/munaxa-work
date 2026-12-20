import type { ReactNode } from 'react';
import type { ShiftView } from '@work/attendance/contracts';

import type { JobPerson } from '../shell/choices';
import { StatRow } from '../shell/stat-board';
import { UiIcon } from '../shell/ui-icons';

import type { AttendanceRegister } from './api';
import { minutes, wallClock } from './exact';
import { Isolated, type AttendanceProps } from './frame';
import { nameIn, type Language } from './locale';
import type { TileSpec } from './overview-tiles';
import { RotaPart } from './rota-view';
import {
  pageOf,
  setupCounts,
  setupHref,
  shiftsShown,
  type SetupList,
  type SetupPart,
  type SetupRights,
  STATUS_TONE,
} from './setup-data';
import { RotasPanel } from './rotas-panel';
import { ShiftChange } from './definition-change';
import { today } from '../shell/page-context';
import { Choose, FilterRow, Head, ListPanel, NewButton, Pill, type PillTone } from './view-frame';

/**
 * Attendance > Shifts and rota (owner mockup, 10 Dec 2026), in the look every Attendance view
 * shares: four tiles, the Shifts | Rota switch, the filter row, the table with page numbers, and
 * the rotas beside it. New shift and New rota open their own forms (owner pick "Build both forms");
 * the Rota part holds the two imports with their templates (owner pick "Both").
 *
 * The mockup's "Assigned schedules" and "Unassigned employees" tiles need a list of who is on which
 * rota that Attendance does not publish yet, so the tiles count what it does: shifts and rotas in
 * use, and the rota days of the last 30 days with the people on them.
 */

const KIND_TONE: Readonly<Record<string, PillTone>> = {
  fixed: 'sky',
  flexible: 'lavender',
  night: 'rose',
  split: 'amber',
  open: 'green',
};

const SetupTiles = ({
  t,
  language,
  register,
}: AttendanceProps & {
  readonly language: Language;
  readonly register: AttendanceRegister;
}): ReactNode => {
  const counts = setupCounts(register.shifts, register.schedules, register.roster);
  const label = (key: string): string => t(`admin.attendanceSetup.tile.${key}`);
  const specs: readonly (TileSpec & { readonly href: string })[] = [
    {
      key: 'shifts',
      icon: 'clock',
      tone: 'rose',
      label: label('shifts'),
      value: counts.shifts,
      href: setupHref(language, 'shifts', {}, 1),
    },
    {
      key: 'rotas',
      icon: 'calendarClock',
      tone: 'lavender',
      label: label('rotas'),
      value: counts.rotas,
      href: `${setupHref(language, 'shifts', {}, 1)}#rotas`,
    },
    {
      key: 'rotaDays',
      icon: 'calendar',
      tone: 'green',
      label: label('rotaDays'),
      value: counts.rotaDays,
      href: setupHref(language, 'rota', {}, 1),
    },
    {
      key: 'people',
      icon: 'users',
      tone: 'amber',
      label: label('people'),
      value: counts.people,
      href: setupHref(language, 'rota', {}, 1),
    },
  ];
  return (
    <StatRow
      figures={specs.map((spec) => ({
        key: spec.key,
        label: spec.label,
        value: spec.value,
        href: spec.href,
      }))}
    />
  );
};

/** The Shifts | Rota switch. */
const PartSwitch = ({
  t,
  language,
  current,
}: AttendanceProps & { readonly language: Language; readonly current: SetupPart }): ReactNode => (
  <nav aria-label={t('admin.attendanceSetup.parts')} className="flex gap-1 border-b border-border">
    {(['shifts', 'rota'] as const).map((part) => (
      <a
        key={part}
        href={setupHref(language, part, {}, 1)}
        aria-current={part === current ? 'page' : undefined}
        className={`-mb-px border-b-2 px-5 py-3 text-sm font-semibold ${
          part === current
            ? 'border-primary text-primary'
            : 'border-transparent text-muted-foreground hover:text-foreground'
        }`}
      >
        {t(`admin.attendanceSetup.part.${part}`)}
      </a>
    ))}
  </nav>
);

const SearchBox = ({ t, q }: AttendanceProps & { readonly q: string | undefined }): ReactNode => (
  <label className="flex h-12 min-w-56 flex-1 items-center gap-3 rounded-xl border border-border bg-card px-4 shadow-xs focus-within:ring-2 focus-within:ring-ring">
    <UiIcon name="search" className="shrink-0 text-muted-foreground" />
    <span className="sr-only">{t('admin.attendanceSetup.search')}</span>
    <input
      type="search"
      name="q"
      defaultValue={q ?? ''}
      placeholder={t('admin.attendanceSetup.search')}
      className="h-full w-full bg-transparent text-sm focus:outline-none"
    />
  </label>
);

const ShiftFilters = ({
  t,
  language,
  filters,
}: AttendanceProps & {
  readonly language: Language;
  readonly filters: Readonly<Record<string, string>>;
}): ReactNode => (
  <FilterRow t={t} view="setup" language={language}>
    <input type="hidden" name="part" value="shifts" />
    <SearchBox t={t} q={filters['q']} />
    <Choose
      t={t}
      name="status"
      label={t('attendance.label.status')}
      value={filters['status']}
      icon="tag"
      options={Object.keys(STATUS_TONE).map((value) => ({
        value,
        label: t(`attendance.definition.${value}`),
      }))}
    />
    <Choose
      t={t}
      name="kind"
      label={t('admin.attendanceSetup.type')}
      value={filters['kind']}
      icon="layers"
      options={Object.keys(KIND_TONE).map((value) => ({
        value,
        label: t(`attendance.shift.${value}`),
      }))}
    />
  </FilterRow>
);

interface ChangeContext {
  readonly back: string;
  readonly today: string;
}

const ShiftRow = ({
  t,
  language,
  shift,
  change,
}: AttendanceProps & {
  readonly language: Language;
  readonly shift: ShiftView;
  /** Present when the reader may change a shift in use (owner test 20 Dec 2026). */
  readonly change: ChangeContext | undefined;
}): ReactNode => (
  <tr className="border-b border-border last:border-0">
    <td className="px-3 py-3">
      <span className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="work-tone-rose grid size-10 shrink-0 place-items-center rounded-xl text-[var(--work-ink)]"
        >
          <UiIcon name="clock" size={20} />
        </span>
        {/* Owner test 20 Dec 2026: the made-up code (night-ac5cb0) stays internal; the name is enough. */}
        <span className="font-semibold">{nameIn(shift.name, language)}</span>
      </span>
    </td>
    <td className="px-3 py-3">
      <Pill tone={KIND_TONE[shift.kind] ?? 'muted'}>{t(`attendance.shift.${shift.kind}`)}</Pill>
    </td>
    <td className="px-3 py-3 whitespace-nowrap tabular-nums">
      <Isolated>{`${wallClock(shift.startLocal)} – ${wallClock(shift.endLocal)}`}</Isolated>
      {shift.crossesMidnight ? (
        <span className="block text-xs text-muted-foreground">
          {t('attendance.label.crossesMidnight')}
        </span>
      ) : null}
    </td>
    <td className="px-3 py-3 tabular-nums">{minutes(t, shift.graceInMinutes)}</td>
    <td className="px-3 py-3 tabular-nums">{minutes(t, shift.graceOutMinutes)}</td>
    <td className="px-3 py-3 tabular-nums">{minutes(t, shift.expectedMinutes)}</td>
    <td className="px-3 py-3">
      <Pill tone={STATUS_TONE[shift.status] ?? 'muted'}>
        {t(`attendance.definition.${shift.status}`)}
      </Pill>
    </td>
    {change === undefined ? null : (
      <td className="px-3 py-3 text-end">
        {shift.status === 'published' ? (
          <ShiftChange t={t} language={language} shift={shift} {...change} />
        ) : null}
      </td>
    )}
  </tr>
);

const SHIFT_HEADINGS = [
  'admin.attendanceSetup.column.shift',
  'admin.attendanceSetup.type',
  'attendance.label.shiftHours',
  'attendance.label.graceIn',
  'attendance.label.graceOut',
  'attendance.label.expectedDay',
  'attendance.label.status',
] as const;

const ShiftsTable = ({
  t,
  language,
  shifts,
  list,
  change,
}: AttendanceProps & {
  readonly language: Language;
  readonly shifts: readonly ShiftView[] | undefined;
  readonly list: SetupList;
  readonly change: ChangeContext | undefined;
}): ReactNode => {
  const shown = pageOf(shiftsShown(shifts ?? [], list.filters, language), list.page);
  const empty =
    shifts === undefined
      ? t('admin.attendanceSetup.unavailable')
      : shown.rows.length === 0
        ? t(shifts.length === 0 ? 'attendance.label.noShifts' : 'admin.attendanceSetup.noMatch')
        : undefined;
  return (
    <ListPanel
      t={t}
      language={language}
      position={shown.position}
      href={(page) => setupHref(language, 'shifts', list.filters, page)}
      empty={empty}
    >
      <table className="w-full text-sm">
        <Head labels={[...SHIFT_HEADINGS.map(t), ...(change === undefined ? [] : [''])]} />
        <tbody>
          {shown.rows.map((shift) => (
            <ShiftRow key={shift.shiftId} t={t} language={language} shift={shift} change={change} />
          ))}
        </tbody>
      </table>
    </ListPanel>
  );
};

const ShiftsPart = ({
  t,
  language,
  register,
  list,
  rights,
}: AttendanceProps & {
  readonly language: Language;
  readonly register: AttendanceRegister;
  readonly list: SetupList;
  readonly rights: SetupRights;
}): ReactNode => {
  const change =
    rights.publish === true
      ? { back: setupHref(language, 'shifts', list.filters, list.page), today: today() }
      : undefined;
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <ShiftFilters t={t} language={language} filters={list.filters} />
          </div>
          {rights.import || rights.roster ? (
            <a
              href={`${setupHref(language, 'rota', {}, 1)}#import`}
              className="inline-flex h-12 items-center gap-2 rounded-xl border border-primary/40 bg-card px-5 text-sm font-semibold whitespace-nowrap text-primary hover:bg-primary/5"
            >
              <UiIcon name="download" size={18} className="rotate-180" />
              {t('admin.attendanceImport.import')}
            </a>
          ) : null}
          {rights.manage ? (
            <NewButton
              href={`/attendance/shifts/new?lang=${language}`}
              label={t('admin.attendanceSetup.newShift')}
            />
          ) : null}
        </div>
        <ShiftsTable
          t={t}
          language={language}
          shifts={register.shifts}
          list={list}
          change={change}
        />
      </div>
      <RotasPanel
        t={t}
        language={language}
        schedules={register.schedules}
        canAdd={rights.manage}
        change={change === undefined ? undefined : { ...change, shifts: register.shifts ?? [] }}
      />
    </div>
  );
};

export const ShiftsView = ({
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
  <>
    <SetupTiles t={t} language={language} register={register} />
    <PartSwitch t={t} language={language} current={list.part} />
    {list.part === 'rota' ? (
      <RotaPart {...{ t, language, register, jobs, list, rights }} />
    ) : (
      <ShiftsPart {...{ t, language, register, list, rights }} />
    )}
  </>
);
