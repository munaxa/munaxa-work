import type { EmploymentView } from '@work/employment/contracts';
import type { OrganizationUnitView, PositionView } from '@work/organization/contracts';

import { apiRead } from '../shell/api-request';
import { photoReferences } from '../shell/person-photos';
import type { Language } from '../shell/locale';
import { nameIn } from './locale';

/**
 * What the Employment list reads (owner mockup, 10 Dec 2026): every job, with the person's name, the
 * job's position under it and its department beside it. The mockup's "Employee #" column repeated
 * the employment number, which is the number people sign in with, so the column names the
 * department instead.
 *
 * Three bounded reads as the signed-in person, jobs, positions and departments, instead of one per
 * row.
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
  readonly department: string | undefined;
  readonly status: string;
  readonly typeCode: string;
  readonly startDate: string;
  /** People's picture reference, when the reader may read the person and there is one. */
  readonly photo?: string;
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

const unitName = (
  unit: OrganizationUnitView | undefined,
  language: Language,
): string | undefined =>
  unit === undefined ? undefined : (nameIn(unit.name, language) ?? unit.code);

const rowOf = (
  job: EmploymentView,
  positions: ReadonlyMap<string, PositionView>,
  units: ReadonlyMap<string, OrganizationUnitView>,
  language: Language,
  photos: ReadonlyMap<string, string> = new Map(),
): DirectoryRow => {
  const positionId = job.assignment?.positionId;
  const unitId = job.assignment?.unitId;
  const name = nameIn(job.personName, language);
  const photo = name === undefined ? undefined : photos.get(job.personId);
  return {
    employmentId: job.employmentId,
    employmentNumber: job.employmentNumber,
    personId: job.personId,
    name,
    position: positionTitle(
      positionId === undefined ? undefined : positions.get(positionId),
      language,
    ),
    department: unitName(unitId === undefined ? undefined : units.get(unitId), language),
    status: job.status,
    typeCode: job.employmentTypeCode,
    startDate: job.startDate,
    ...(photo === undefined ? {} : { photo }),
  };
};

export const loadDirectory = async (
  language: Language,
  asOf: string | undefined,
): Promise<DirectoryForDisplay> => {
  const dated = asOf === undefined ? '' : `&asOf=${encodeURIComponent(asOf)}`;
  const [jobs, positions, units, photos] = await Promise.all([
    apiRead<Paged<EmploymentView>>(`/employments?${PAGE}${dated}`),
    apiRead<Paged<PositionView>>(`/organization/positions?${PAGE}`),
    apiRead<Paged<OrganizationUnitView>>(`/organization/units?${PAGE}`),
    photoReferences(),
  ]);
  if (jobs === undefined) return { rows: [], unavailable: true };
  const positionById = new Map((positions?.items ?? []).map((item) => [item.id, item] as const));
  const unitById = new Map((units?.items ?? []).map((unit) => [unit.id, unit] as const));
  return {
    rows: jobs.items.map((job) => rowOf(job, positionById, unitById, language, photos)),
    unavailable: false,
  };
};
