import type {
  ImportBatchView,
  RosterEntryView,
  ScheduleView,
  ShiftView,
} from '@work/attendance/contracts';

import type { JobPerson } from '../shell/choices';
import { positionOf, type PagePosition } from '../shell/page-numbers';

import { nameIn, type Language } from './locale';
import { filtersFrom, pageNumberOf, type Parameter, type PillTone } from './view-frame';

/**
 * What Attendance > Shifts and rota lists (owner mockup, 10 Dec 2026), worked out from the shifts,
 * rotas, rota days and imports the register already read: nothing here asks the API again. The
 * page has two parts, Shifts and Rota, each with its own filters and ten rows a page.
 */

export const SETUP_SIZE = 10;
export const PARTS = ['shifts', 'rota'] as const;
export type SetupPart = (typeof PARTS)[number];

const SHIFT_FILTERS = ['q', 'status', 'kind'] as const;
const ROTA_FILTERS = ['employmentId', 'rosterKind'] as const;

export interface SetupList {
  readonly part: SetupPart;
  readonly filters: Readonly<Record<string, string>>;
  readonly page: number;
}

export const loadSetupList = (parameter: Parameter): SetupList => {
  const part: SetupPart = parameter('part') === 'rota' ? 'rota' : 'shifts';
  return {
    part,
    filters: filtersFrom(parameter, part === 'rota' ? ROTA_FILTERS : SHIFT_FILTERS),
    page: pageNumberOf(parameter('page')),
  };
};

export interface SetupRights {
  readonly manage: boolean;
  /** `attendance.schedule.publish`: may change a shift or rota in use (owner test 20 Dec 2026). */
  readonly publish?: boolean;
  readonly roster: boolean;
  readonly import: boolean;
  /** `attendance.correct.approve`: decides employees' missed-punch requests. */
  readonly decideCorrections: boolean;
}

export const setupHref = (
  language: Language,
  part: SetupPart,
  filters: Readonly<Record<string, string>>,
  page: number,
): string =>
  `/attendance?${new URLSearchParams({
    view: 'setup',
    part,
    ...filters,
    ...(page > 1 ? { page: String(page) } : {}),
    lang: language,
  }).toString()}`;

/** How a shift's or rota's state reads. */
export const STATUS_TONE: Readonly<Record<string, PillTone>> = {
  published: 'green',
  draft: 'amber',
  superseded: 'muted',
};

export interface Paged<TItem> {
  readonly rows: readonly TItem[];
  readonly position: PagePosition;
}

/** One page of a list worked out here. */
export const pageOf = <TItem>(items: readonly TItem[], page: number): Paged<TItem> => {
  const position = positionOf(page, SETUP_SIZE, items.length);
  const first = (position.page - 1) * SETUP_SIZE;
  return { rows: items.slice(first, first + SETUP_SIZE), position };
};

/** The shifts the Shifts part shows: by name or code, status and type, by name. */
export const shiftsShown = (
  shifts: readonly ShiftView[],
  filters: Readonly<Record<string, string>>,
  language: Language,
): readonly ShiftView[] => {
  const words = (filters['q'] ?? '').trim().toLowerCase();
  return (
    [...shifts]
      // A changed shift's old version stays readable but is not listed unless asked for.
      .filter((shift) =>
        filters['status'] === undefined
          ? shift.status !== 'superseded'
          : shift.status === filters['status'],
      )
      .filter((shift) => filters['kind'] === undefined || shift.kind === filters['kind'])
      .filter(
        (shift) =>
          words === '' ||
          [shift.code, shift.name.en, shift.name.ar].some((value) =>
            value.toLowerCase().includes(words),
          ),
      )
      .sort((left, right) =>
        nameIn(left.name, language).localeCompare(nameIn(right.name, language)),
      )
  );
};

/** The rota days the Rota part shows: by person and kind, newest first. */
export const rosterShown = (
  roster: readonly RosterEntryView[],
  filters: Readonly<Record<string, string>>,
): readonly RosterEntryView[] =>
  [...roster]
    .filter(
      (entry) =>
        filters['employmentId'] === undefined || entry.employmentId === filters['employmentId'],
    )
    .filter((entry) => filters['rosterKind'] === undefined || entry.kind === filters['rosterKind'])
    .sort((left, right) => right.onDate.localeCompare(left.onDate));

export interface SetupCounts {
  readonly shifts: number;
  readonly rotas: number;
  readonly rotaDays: number;
  readonly people: number;
}

/** The four tiles: shifts in use, rotas in use, rota days in the window and the people on them. */
export const setupCounts = (
  shifts: readonly ShiftView[] | undefined,
  schedules: readonly ScheduleView[] | undefined,
  roster: readonly RosterEntryView[] | undefined,
): SetupCounts => ({
  shifts: (shifts ?? []).filter((shift) => shift.status === 'published').length,
  rotas: (schedules ?? []).filter((schedule) => schedule.status === 'published').length,
  rotaDays: (roster ?? []).length,
  people: new Set((roster ?? []).map((entry) => entry.employmentId)).size,
});

/** The latest imports first, the five most recent. */
export const recentImports = (
  imports: readonly ImportBatchView[] | undefined,
): readonly ImportBatchView[] =>
  [...(imports ?? [])]
    .sort(
      (left, right) => new Date(right.submittedAt).getTime() - new Date(left.submittedAt).getTime(),
    )
    .slice(0, 5);

/** Who is still working here, for the rota's people pickers. */
export const currentPeople = (jobs: ReadonlyMap<string, JobPerson>): readonly JobPerson[] =>
  [...jobs.entries()]
    .filter(([, job]) => !job.ended)
    .map(([, job]) => job)
    .sort((left, right) => (left.name ?? left.number).localeCompare(right.name ?? right.number));
