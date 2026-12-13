import type { LeaveCalendarEntryView, LeaveTypeView } from '@work/leave/contracts';
import type { EstablishmentPostureView, OrganizationTree } from '@work/organization/contracts';
import type { PersonProfileView } from '@work/people/contracts';

import { flatten } from '../organization/structure-data';
import type { Holiday } from '../organization/week-forms';
import { comingRows } from '../reports/coming-dates-report';
import { occasionsIn } from '../reports/people-more-reports';
import { addDays, type ReportRequest } from '../reports/request';
import { profilesOf } from '../reports/people-reports';
import { nameIn, scoped, workforceFor, type Employee, type Workforce } from '../reports/sources';
import { apiRead } from '../shell/api-request';
import type { Language, Translate } from '../shell/locale';
import { holds, type SessionProfile } from '../shell/session-profile';

/**
 * The lower half of Home (owner, 13 Dec 2026): who is away this week, what is coming up, and the
 * company's people in numbers. Each panel is read only when the reader holds the permission behind
 * it, as the reader, and a panel whose read failed is left out rather than shown empty.
 */

export interface AwayEntry {
  readonly requestId: string;
  readonly who: string;
  readonly type: string;
  readonly from: string;
  readonly to: string;
}

export interface Away {
  readonly entries: readonly AwayEntry[];
  /** People away today, and how many of them on each leave type. */
  readonly today: number;
  readonly todayByType: readonly { readonly type: string; readonly count: number }[];
}

export interface ComingEntry {
  readonly key: string;
  readonly who: string;
  readonly what: string;
  readonly date: string;
}

export interface PeopleFacts {
  readonly employees: number;
  readonly joined: number;
  readonly leaving: number;
  /** Approved places nobody fills; absent when the structure could not be read. */
  readonly openPositions?: number;
}

export interface Coming {
  readonly entries: readonly ComingEntry[];
  /**
   * Some dates could not be read for everybody (review 13 Dec L-2): too many people for Home to
   * read each file, or files without the dates the reader may see. The list says so and points to
   * the report.
   */
  readonly partial: boolean;
}

export interface HomeMore {
  readonly away?: Away;
  readonly coming?: Coming;
  readonly people?: PeopleFacts;
}

const WEEK_DAYS = 6;
/** Home reads at most this many people's files (review 13 Dec M-1); the report reads everybody. */
export const HOME_PROFILE_LIMIT = 200;
/** And at most this many units' establishments for "Open positions". */
export const HOME_UNIT_LIMIT = 50;
const COMING_DAYS = 13;
const COMING_SHOWN = 5;

const whenHeld = async <TValue>(
  held: boolean,
  read: () => Promise<TValue | undefined>,
): Promise<TValue | undefined> => {
  if (!held) return undefined;
  try {
    return await read();
  } catch {
    return undefined;
  }
};

const awayToday = (
  entries: readonly LeaveCalendarEntryView[],
  types: ReadonlyMap<string, string>,
  today: string,
): Pick<Away, 'today' | 'todayByType'> => {
  const people = new Map(
    entries.filter((entry) => entry.onDate === today).map((e) => [e.employmentId, e.leaveTypeId]),
  );
  const counts = new Map<string, number>();
  for (const typeId of people.values()) {
    const type = types.get(typeId) ?? '';
    counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  return {
    today: people.size,
    todayByType: [...counts.entries()].map(([type, count]) => ({ type, count })),
  };
};

/** Every request in the week, once, from its first to its last day away. */
export const awayFrom = (
  entries: readonly LeaveCalendarEntryView[],
  names: ReadonlyMap<string, string>,
  types: ReadonlyMap<string, string>,
  today: string,
): Away => {
  const byRequest = new Map<string, AwayEntry>();
  for (const entry of entries) {
    const seen = byRequest.get(entry.leaveRequestId);
    byRequest.set(entry.leaveRequestId, {
      requestId: entry.leaveRequestId,
      who: names.get(entry.employmentId) ?? '',
      type: types.get(entry.leaveTypeId) ?? '',
      from: seen === undefined || entry.onDate < seen.from ? entry.onDate : seen.from,
      to: seen === undefined || entry.onDate > seen.to ? entry.onDate : seen.to,
    });
  }
  const { today: count, todayByType } = awayToday(entries, types, today);
  return {
    entries: [...byRequest.values()].sort((a, b) => a.from.localeCompare(b.from)),
    today: count,
    todayByType,
  };
};

const loadAway = async (
  today: string,
  language: Language,
  names: ReadonlyMap<string, string>,
): Promise<Away | undefined> => {
  const [calendar, types] = await Promise.all([
    apiRead<{ readonly entries?: readonly LeaveCalendarEntryView[] }>(
      `/leave/requests/calendar?from=${today}&to=${addDays(today, WEEK_DAYS)}`,
    ),
    apiRead<{ readonly items?: readonly LeaveTypeView[] }>('/leave/types'),
  ]);
  if (calendar?.entries === undefined) return undefined;
  const typeNames = new Map(
    (types?.items ?? []).map((type) => [
      type.leaveTypeId,
      nameIn(type.name, language) ?? type.code,
    ]),
  );
  return awayFrom(calendar.entries, names, typeNames, today);
};

const holidaysIn = async (from: string, to: string, language: Language): Promise<ComingEntry[]> => {
  const view = await apiRead<{ readonly days?: readonly (Holiday & { readonly kind: string })[] }>(
    `/organization/working-calendar?from=${from}&to=${to}`,
  );
  return (view?.days ?? [])
    .filter((day) => day.kind === 'holiday')
    .map((day) => ({
      key: `holiday:${day.onDate}`,
      who: nameIn(day.name, language) ?? '',
      what: 'holiday',
      date: day.onDate,
    }));
};

/**
 * Everybody's files, read once for both birthdays and the dates of the coming-dates report, and
 * only when there are few enough people for one Home visit (review 13 Dec M-1).
 */
export const sharedRead = async (
  workforce: Workforce,
): Promise<{
  readonly profiles: ReadonlyMap<string, PersonProfileView>;
  readonly cut: boolean;
}> => {
  const people = scoped(workforce).filter((employee) => employee.status !== 'ended');
  if (people.length > HOME_PROFILE_LIMIT) return { profiles: new Map(), cut: true };
  const read = await profilesOf(people);
  return { profiles: read.profiles, cut: read.cut };
};

const comingFrom = (
  t: Translate,
  occasions: Awaited<ReturnType<typeof occasionsIn>> | undefined,
  dates: Awaited<ReturnType<typeof comingRows>> | undefined,
  holidays: readonly ComingEntry[] | undefined,
): ComingEntry[] => [
  ...(occasions?.occasions ?? []).map((one) => ({
    key: `${one.what}:${one.employee.employmentId}:${one.date}`,
    who: one.employee.name ?? one.employee.number,
    what:
      one.what === 'birthday'
        ? t('admin.home.coming.birthday')
        : t('admin.home.coming.years').replace('{years}', String(one.years)),
    date: one.date,
  })),
  ...(dates?.rows ?? []).map((row) => ({
    key: `${row.what}:${row.employee.employmentId}:${row.date}:${row.detail}`,
    who: row.employee.name ?? row.employee.number,
    what: row.what,
    date: row.date,
  })),
  ...(holidays ?? []).map((one) => ({ ...one, what: t('admin.home.coming.holiday') })),
];

const isPartial = (
  files: { readonly cut: boolean },
  occasions: Awaited<ReturnType<typeof occasionsIn>> | undefined,
  dates: Awaited<ReturnType<typeof comingRows>> | undefined,
): boolean => files.cut || occasions?.birthSeen !== true || dates?.complete !== true;

const peopleDates = async (
  request: ReportRequest,
  workforce: Workforce,
): Promise<{ readonly entries: ComingEntry[]; readonly partial: boolean } | undefined> => {
  const files = await sharedRead(workforce);
  const shared = { workforce, profiles: files.profiles };
  const [occasions, dates] = await Promise.all([
    whenHeld(true, () => occasionsIn(request, shared)),
    whenHeld(true, () => comingRows(request, shared)),
  ]);
  if (occasions === undefined && dates === undefined) return undefined;
  return {
    entries: comingFrom(request.t, occasions, dates, undefined),
    partial: isPartial(files, occasions, dates),
  };
};

/** Birthdays, work anniversaries, probation and contract ends, expiring papers, holidays. */
const loadComing = async (
  profile: SessionProfile | undefined,
  request: ReportRequest,
  workforce: Workforce | undefined,
): Promise<Coming | undefined> => {
  const [people, holidays] = await Promise.all([
    whenHeld(holds(profile, 'employment.export') && workforce !== undefined, () =>
      peopleDates(request, workforce as Workforce),
    ),
    whenHeld(holds(profile, 'organization.hierarchy.read'), () =>
      holidaysIn(request.from, request.to, request.language),
    ),
  ]);
  if (people === undefined && holidays === undefined) return undefined;
  const entries = [
    ...(people?.entries ?? []),
    ...comingFrom(request.t, undefined, undefined, holidays),
  ];
  return {
    entries: entries.sort((a, b) => a.date.localeCompare(b.date)).slice(0, COMING_SHOWN),
    partial: people?.partial === true,
  };
};

const working = (job: Employee): boolean =>
  job.status !== 'ended' && job.status !== 'draft' && job.status !== 'pending_approval';

/** People in numbers, from the jobs the reader may read, this calendar month. */
export const peopleFrom = (jobs: readonly Employee[], today: string): PeopleFacts => {
  const month = today.slice(0, 7);
  return {
    employees: jobs.filter(working).length,
    joined: jobs.filter((job) => working(job) && job.startDate.slice(0, 7) === month).length,
    leaving: jobs.filter((job) => job.endDate !== undefined && job.endDate.slice(0, 7) === month)
      .length,
  };
};

/**
 * Approved places nobody fills, over every unit. Left out (not 0) when there are more units than
 * Home reads or any unit's read failed (review 13 Dec L-1): a short sum would look complete.
 */
const openPositions = async (): Promise<number | undefined> => {
  const tree = await apiRead<OrganizationTree>('/organization/hierarchy');
  if (tree === undefined) return undefined;
  const units = flatten(tree.roots);
  if (units.length > HOME_UNIT_LIMIT) return undefined;
  const postures = await Promise.all(
    units.map((one) =>
      apiRead<readonly EstablishmentPostureView[]>(
        `/organization/units/${one.node.unit.id}/establishment`,
      ),
    ),
  );
  return openFrom(postures);
};

export const openFrom = (
  postures: readonly (readonly EstablishmentPostureView[] | undefined)[],
): number | undefined =>
  postures.some((one) => one === undefined)
    ? undefined
    : postures.flat().reduce((sum, posture) => sum + Math.max(0, posture?.vacant ?? 0), 0);

export const loadHomeMore = async (
  profile: SessionProfile | undefined,
  today: string,
  language: Language,
  t: Translate,
): Promise<HomeMore> => {
  const request: ReportRequest = {
    language,
    t,
    from: today,
    to: addDays(today, COMING_DAYS),
    today,
  };
  // One read of the workforce, shared by names, people counts and Coming up (review M-1).
  const workforce = await whenHeld(holds(profile, 'employment.employment.read'), () =>
    workforceFor(request, today),
  );
  const names = new Map((workforce?.all ?? []).map((job) => [job.employmentId, job.name ?? '']));
  const [away, coming, open] = await Promise.all([
    whenHeld(holds(profile, 'leave.read'), () => loadAway(today, language, names)),
    loadComing(profile, request, workforce),
    whenHeld(holds(profile, 'organization.hierarchy.read'), openPositions),
  ]);
  return {
    ...(away === undefined ? {} : { away }),
    ...(coming === undefined ? {} : { coming }),
    ...(workforce === undefined
      ? {}
      : {
          people: {
            ...peopleFrom(workforce.all, today),
            ...(open === undefined ? {} : { openPositions: open }),
          },
        }),
  };
};
