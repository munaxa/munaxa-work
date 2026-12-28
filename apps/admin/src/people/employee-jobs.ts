import type { EmploymentView } from '@work/employment/contracts';
import type { OrganizationUnitView, PositionView } from '@work/organization/contracts';
import type { PersonView } from '@work/people/contracts';

import { gradeNameOf, loadGrades, type GradeView } from '../grades/grades-api';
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
  /** The position, for its job description (owner 22 Dec 2026: written once on the position). */
  readonly positionId?: string | undefined;
  readonly description?: string | undefined;
  /** The staff grade's name (owner, 28 Dec 2026), when the job has one. */
  readonly grade?: string | undefined;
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

type Catalogue<TItem> = ReadonlyMap<string, TItem>;

const labelOf = (
  entry: { readonly code: string } | undefined,
  name: Readonly<Record<string, string>> | undefined,
  language: Language,
): string | undefined => (entry === undefined ? undefined : (nameIn(name, language) ?? entry.code));

/** One job as the list shows it, with its department and position named. */
const employeeJobOf = (
  job: EmploymentView,
  units: Catalogue<OrganizationUnitView>,
  positions: Catalogue<PositionView>,
  language: Language,
  grades: readonly GradeView[] = [],
): EmployeeJob => {
  const unit = job.assignment === undefined ? undefined : units.get(job.assignment.unitId);
  const positionId = job.assignment?.positionId;
  const position = positionId === undefined ? undefined : positions.get(positionId);
  return {
    employmentId: job.employmentId,
    employmentNumber: job.employmentNumber,
    startDate: job.startDate,
    ended: job.status === 'ended',
    position: labelOf(position, position?.title, language),
    department: labelOf(unit, unit?.name, language),
    positionId,
    description: nameIn(position?.description, language),
    grade: gradeNameOf(grades, job.employmentClassCode, language),
  };
};

export const loadEmployeeJobs = async (
  language: Language,
): Promise<ReadonlyMap<string, EmployeeJob>> => {
  const [jobs, units, positions, grades] = await Promise.all([
    apiRead<Paged<EmploymentView>>(`/employments?${PAGE}`),
    apiRead<Paged<OrganizationUnitView>>(`/organization/units?${PAGE}`),
    apiRead<Paged<PositionView>>(`/organization/positions?${PAGE}`),
    loadGrades(),
  ]);
  const unitById = new Map((units?.items ?? []).map((unit) => [unit.id, unit] as const));
  const positionById = new Map((positions?.items ?? []).map((item) => [item.id, item] as const));

  const byPerson = new Map<string, EmployeeJob>();
  for (const job of [...(jobs?.items ?? [])].sort(preferred)) {
    if (!byPerson.has(job.personId)) {
      byPerson.set(job.personId, employeeJobOf(job, unitById, positionById, language, grades));
    }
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

/**
 * A person's own jobs, each named with its position and department (owner 22 Dec 2026: a job is
 * never shown as a number), the current one first, then the latest to start. From the person's own
 * jobs, so a company with more than a page of jobs still names them.
 */
export const namedJobsOf = async (
  jobs: readonly EmploymentView[],
  language: Language,
): Promise<readonly EmployeeJob[]> => {
  if (jobs.length === 0) return [];
  const [units, positions] = await Promise.all([
    apiRead<Paged<OrganizationUnitView>>(`/organization/units?${PAGE}`),
    apiRead<Paged<PositionView>>(`/organization/positions?${PAGE}`),
  ]);
  const unitById = new Map((units?.items ?? []).map((unit) => [unit.id, unit] as const));
  const positionById = new Map((positions?.items ?? []).map((item) => [item.id, item] as const));
  return [...jobs]
    .sort(preferred)
    .map((job) => employeeJobOf(job, unitById, positionById, language));
};

/** The job a person's own page leads with: the current one, else the most recent. */
export const leadingJobOf = async (
  jobs: readonly EmploymentView[],
  language: Language,
): Promise<EmployeeJob | undefined> => (await namedJobsOf(jobs, language))[0];

/** How a job is named on the person's page: position and department, else its start. */
export const jobLabel = (job: EmployeeJob | undefined, fallback: string): string => {
  const named = [job?.position, job?.department].filter(Boolean).join(' · ');
  return named === '' ? fallback : named;
};
