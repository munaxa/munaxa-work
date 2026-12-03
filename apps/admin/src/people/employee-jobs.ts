import type { EmploymentView } from '@work/employment/contracts';
import type { OrganizationUnitView, PositionView } from '@work/organization/contracts';
import type { PersonView } from '@work/people/contracts';

import { apiRead } from '../shell/api-request';
import type { Language } from '../shell/locale';

/**
 * What the Employees list shows beside each person (owner request 3 Dec 2026): their job's
 * employee number, position, department and start date, all named. Three bounded reads as the
 * signed-in person — jobs, departments, positions — instead of one per row.
 */

const PAGE = 'page=1&size=100';

interface Paged<TItem> {
  readonly items: readonly TItem[];
}

export interface EmployeeJob {
  readonly employmentId: string;
  readonly employmentNumber: string;
  readonly startDate: string;
  readonly ended: boolean;
  readonly position: string | undefined;
  readonly department: string | undefined;
}

const nameIn = (
  name: Readonly<Record<string, string | undefined>> | undefined,
  language: Language,
): string | undefined => {
  const chosen = name?.[language]?.trim() || name?.[language === 'ar' ? 'en' : 'ar']?.trim();
  return chosen === undefined || chosen === '' ? undefined : chosen;
};

/** The job the list shows: one still running first, then the latest to start. */
const preferred = (left: EmploymentView, right: EmploymentView): number =>
  Number(left.status === 'ended') - Number(right.status === 'ended') ||
  right.startDate.localeCompare(left.startDate);

export const loadEmployeeJobs = async (
  language: Language,
): Promise<ReadonlyMap<string, EmployeeJob>> => {
  const [jobs, units, positions] = await Promise.all([
    apiRead<Paged<EmploymentView>>(`/employments?${PAGE}`),
    apiRead<Paged<OrganizationUnitView>>(`/organization/units?${PAGE}`),
    apiRead<Paged<PositionView>>(`/organization/positions?${PAGE}`),
  ]);
  const unitName = new Map((units?.items ?? []).map((unit) => [unit.id, unit] as const));
  const positionName = new Map((positions?.items ?? []).map((item) => [item.id, item] as const));

  const byPerson = new Map<string, EmployeeJob>();
  for (const job of [...(jobs?.items ?? [])].sort(preferred)) {
    if (byPerson.has(job.personId)) continue;
    const unit = job.assignment === undefined ? undefined : unitName.get(job.assignment.unitId);
    const position =
      job.assignment?.positionId === undefined
        ? undefined
        : positionName.get(job.assignment.positionId);
    byPerson.set(job.personId, {
      employmentId: job.employmentId,
      employmentNumber: job.employmentNumber,
      startDate: job.startDate,
      ended: job.status === 'ended',
      position:
        position === undefined ? undefined : (nameIn(position.title, language) ?? position.code),
      department: unit === undefined ? undefined : (nameIn(unit.name, language) ?? unit.code),
    });
  }
  return byPerson;
};

/**
 * Whether a person matches what was typed in the list's search: either name in either language,
 * the person number, or the employee number of their job.
 */
export const matches = (
  person: PersonView,
  job: EmployeeJob | undefined,
  query: string | undefined,
): boolean => {
  const term = query?.trim().toLowerCase() ?? '';
  if (term === '') return true;
  return [
    person.legalName.en,
    person.legalName.ar,
    person.preferredName?.en,
    person.preferredName?.ar,
    person.personNumber,
    job?.employmentNumber,
  ].some((value) => value?.toLowerCase().includes(term) === true);
};
