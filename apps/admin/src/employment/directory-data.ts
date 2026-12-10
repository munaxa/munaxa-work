import type { EmploymentView } from '@work/employment/contracts';
import type { PositionView } from '@work/organization/contracts';
import type { PersonView } from '@work/people/contracts';

import { apiRead } from '../shell/api-request';
import type { Language } from '../shell/locale';
import { nameIn } from './locale';

/**
 * What the Employment list reads (owner mockup, 10 Dec 2026): every job, with the person's name, the
 * job's position under it and the person's own employee number beside it.
 *
 * Three bounded reads as the signed-in person, jobs, positions and people, instead of one per row.
 * The API serves at most 100 a page; the list used to show only its default first 25 jobs, so a
 * company of 28 lost three. Search, filters, order and pages work on these rows, like the
 * Employees list.
 */

const PAGE = 'page=1&size=100';

interface Paged<TItem> {
  readonly items: readonly TItem[];
  readonly total?: number;
}

export interface DirectoryRow {
  readonly employmentId: string;
  readonly employmentNumber: string;
  readonly personId: string;
  readonly name: string | undefined;
  readonly position: string | undefined;
  readonly employeeNumber: string | undefined;
  readonly status: string;
  readonly typeCode: string;
  readonly startDate: string;
}

export interface DirectoryForDisplay {
  readonly rows: readonly DirectoryRow[];
  /** True when the API could not be reached or refused the caller. */
  readonly unavailable: boolean;
}

const positionTitle = (
  position: PositionView | undefined,
  language: Language,
): string | undefined =>
  position === undefined ? undefined : (nameIn(position.title, language) ?? position.code);

const rowOf = (
  job: EmploymentView,
  positions: ReadonlyMap<string, PositionView>,
  numbers: ReadonlyMap<string, string>,
  language: Language,
): DirectoryRow => {
  const positionId = job.assignment?.positionId;
  return {
    employmentId: job.employmentId,
    employmentNumber: job.employmentNumber,
    personId: job.personId,
    name: nameIn(job.personName, language),
    position: positionTitle(
      positionId === undefined ? undefined : positions.get(positionId),
      language,
    ),
    employeeNumber: numbers.get(job.personId),
    status: job.status,
    typeCode: job.employmentTypeCode,
    startDate: job.startDate,
  };
};

export const loadDirectory = async (
  language: Language,
  asOf: string | undefined,
): Promise<DirectoryForDisplay> => {
  const dated = asOf === undefined ? '' : `&asOf=${encodeURIComponent(asOf)}`;
  const [jobs, positions, people] = await Promise.all([
    apiRead<Paged<EmploymentView>>(`/employments?${PAGE}${dated}`),
    apiRead<Paged<PositionView>>(`/organization/positions?${PAGE}`),
    apiRead<Paged<PersonView>>(`/people?${PAGE}`),
  ]);
  if (jobs === undefined) return { rows: [], unavailable: true };
  const positionById = new Map((positions?.items ?? []).map((item) => [item.id, item] as const));
  const numberByPerson = new Map(
    (people?.items ?? []).map((person) => [person.personId, person.personNumber] as const),
  );
  return {
    rows: jobs.items.map((job) => rowOf(job, positionById, numberByPerson, language)),
    unavailable: false,
  };
};
