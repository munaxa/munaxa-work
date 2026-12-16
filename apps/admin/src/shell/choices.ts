import type { EmploymentView } from '@work/employment/contracts';
import type { LeaveTypeView } from '@work/leave/contracts';
import type {
  OrganizationUnitTypeView,
  OrganizationUnitView,
  PositionView,
} from '@work/organization/contracts';
import type { PersonView } from '@work/people/contracts';

import { apiRead } from './api-request';
import { photoReferences } from './person-photos';
import type { Choice } from './form-kit';
import type { Language } from './locale';

/**
 * The lists a form offers to choose from: units, positions, people, jobs, leave types.
 *
 * Each is one bounded read as the signed-in person. A list the person may not read is simply
 * empty, and the form then says there is nothing to choose rather than offering identifiers to type:
 * the walkthrough found people admitted by raw identifiers nobody could see anywhere (C-1), and a
 * form that asks for one repeats that.
 *
 * The bound is the API's: it clamps a page, and a company with more than a page of units searches
 * by name instead. Choices are labelled in the reader's language with the code beside it, because
 * two departments called "Operations" in two branches are told apart by their codes.
 */

const PAGE = 'page=1&size=100';

interface Paged<TItem> {
  readonly items: readonly TItem[];
}

const nameIn = (
  name:
    { readonly en?: string; readonly ar?: string } | Readonly<Record<string, string>> | undefined,
  language: Language,
): string | undefined => {
  if (name === undefined) return undefined;
  const record = name as Readonly<Record<string, string | undefined>>;
  const preferred = record[language];
  if (preferred !== undefined && preferred.trim() !== '') return preferred;
  return record[language === 'ar' ? 'en' : 'ar'];
};

const labelled = (name: string | undefined, code: string): string =>
  name === undefined || name === '' ? code : `${name} (${code})`;

const itemsOf = <TItem>(answer: Paged<TItem> | readonly TItem[] | undefined): readonly TItem[] =>
  answer === undefined ? [] : Array.isArray(answer) ? answer : (answer as Paged<TItem>).items;

export const unitChoices = async (language: Language): Promise<Choice[]> =>
  itemsOf(await apiRead<Paged<OrganizationUnitView>>(`/organization/units?${PAGE}`))
    .filter((unit) => unit.status !== 'closed')
    .map((unit) => ({ value: unit.id, label: labelled(nameIn(unit.name, language), unit.code) }));

export const unitTypeChoices = async (language: Language): Promise<Choice[]> =>
  itemsOf(await apiRead<readonly OrganizationUnitTypeView[]>('/organization/unit-types'))
    .filter((type) => type.status !== 'closed' && type.status !== 'inactive')
    .map((type) => ({ value: type.id, label: labelled(nameIn(type.name, language), type.code) }));

export const positionChoices = async (language: Language): Promise<Choice[]> =>
  itemsOf(await apiRead<Paged<PositionView>>(`/organization/positions?${PAGE}`))
    .filter((position) => position.status !== 'closed')
    .map((position) => ({
      value: position.id,
      label: labelled(nameIn(position.title, language), position.code),
    }));

export const personChoices = async (language: Language): Promise<Choice[]> =>
  itemsOf(await apiRead<Paged<PersonView>>(`/people?${PAGE}`))
    .filter((person) => person.status !== 'archived' && person.status !== 'merged')
    .map((person) => ({
      value: person.personId,
      label: labelled(nameIn(person.legalName, language), person.personNumber),
    }));

/** Jobs, named by the person when the reader may read people, else by the employment number. */
export const employmentChoices = async (
  language: Language,
  { inForceOnly = false }: { readonly inForceOnly?: boolean } = {},
): Promise<Choice[]> =>
  itemsOf(await apiRead<Paged<EmploymentView>>(`/employments?${PAGE}`))
    // Leave is only for jobs in force (owner test 10 Dec 2026): not a draft, not one waiting for
    // approval, not one that ended. Other screens also offer jobs still being prepared.
    .filter((employment) =>
      inForceOnly
        ? employment.status === 'active' || employment.status === 'suspended'
        : employment.status !== 'ended',
    )
    .map((employment) => ({
      value: employment.employmentId,
      label: labelled(nameIn(employment.personName, language), employment.employmentNumber),
    }));

/** Leave types as choices, from a list already read. */
export const typeChoicesFrom = (
  types: readonly LeaveTypeView[],
  language: Language,
  status?: string,
): Choice[] =>
  types
    .filter((type) => status === undefined || type.status === status)
    .map((type) => ({ value: type.leaveTypeId, label: labelled(type.name[language], type.code) }));

export const leaveTypeChoices = async (language: Language, status?: string): Promise<Choice[]> =>
  typeChoicesFrom(
    itemsOf(await apiRead<{ readonly items: readonly LeaveTypeView[] }>('/leave/types')),
    language,
    status,
  );

/** Employment to the person's name, for screens of modules that hold no names (M-2). */
export const employmentNames = async (language: Language): Promise<ReadonlyMap<string, string>> =>
  new Map(
    itemsOf(await apiRead<Paged<EmploymentView>>(`/employments?${PAGE}`)).flatMap((employment) => {
      const name = nameIn(employment.personName, language);
      return name === undefined ? [] : [[employment.employmentId, name] as const];
    }),
  );

/** Person to the job they hold now, for the people register's "Open job" link (F3). */
export const currentJobs = async (): Promise<ReadonlyMap<string, string>> =>
  new Map(
    itemsOf(await apiRead<Paged<EmploymentView>>(`/employments?${PAGE}`))
      .filter((employment) => employment.status !== 'ended')
      .map((employment) => [employment.personId, employment.employmentId] as const),
  );

/** One job as a screen names it: the person when the reader may know them, and the employee number. */
export interface JobPerson {
  readonly employmentId: string;
  /** Absent when the reader may not read the person. */
  readonly name?: string;
  /** The employee number (`EMP-2026-000123`) people sign in with and HR quotes. */
  readonly number: string;
  readonly ended: boolean;
  /** The person behind the job, for their picture. */
  readonly personId?: string;
  /**
   * People's reference to their picture (`people-photo.<id>`), present only when the reader may
   * read the person and People holds one (owner test 16 Dec 2026: the photo on every screen).
   */
  readonly photo?: string;
}

/** The person and their picture, for a job the reader may read the person of. */
const pictureOf = (
  employment: EmploymentView,
  named: boolean,
  photos: ReadonlyMap<string, string>,
): { readonly personId: string; readonly photo?: string } => {
  const photo = named ? photos.get(employment.personId) : undefined;
  return { personId: employment.personId, ...(photo === undefined ? {} : { photo }) };
};

const JOB_PAGE = 100;
const JOB_PAGES = 10;

interface PagedJobs {
  readonly items: readonly EmploymentView[];
  readonly total?: number;
}

/**
 * Every job the reader may see, named, for screens of modules that hold no names (owner ask
 * 6 Dec 2026: attendance and leave showed a long identifier where a person belongs).
 *
 * One read per 100 jobs (the largest page Employment answers; asking for 200 got 100 and stopped
 * there), at most ten, made once per page rather than once per row. A reader who may not read
 * people gets numbers only; one who may not read jobs gets an empty list, and the screens then fall
 * back to the identifier.
 */
export const jobPeople = async (
  language: Language,
  { photos: withPhotos = true }: { readonly photos?: boolean } = {},
): Promise<readonly JobPerson[]> => {
  const found: JobPerson[] = [];
  // Asked alongside the first page of jobs, not after: the pictures are one shared read per request.
  // A caller that only names people in text (labels, imports) skips them.
  const pictures = withPhotos ? photoReferences() : Promise.resolve(new Map<string, string>());
  for (let page = 1; page <= JOB_PAGES; page += 1) {
    const [answer, photos] = await Promise.all([
      apiRead<PagedJobs>(`/employments?page=${String(page)}&size=${String(JOB_PAGE)}`),
      pictures,
    ]);
    const items = itemsOf(answer);
    for (const employment of items) {
      const name = nameIn(employment.personName, language);
      found.push({
        employmentId: employment.employmentId,
        ...(name === undefined ? {} : { name }),
        number: employment.employmentNumber,
        ended: employment.status === 'ended',
        ...pictureOf(employment, name !== undefined, photos),
      });
    }
    const total = answer === undefined || Array.isArray(answer) ? undefined : answer.total;
    if (items.length < JOB_PAGE || (total !== undefined && found.length >= total)) break;
  }
  return found;
};

/**
 * Job to name, and job to the whole person with their picture, from one read of the jobs: for the
 * screens that print names from a map and put a face beside them (owner test 16 Dec 2026).
 */
export const namesAndFaces = async (
  language: Language,
): Promise<{
  readonly names: ReadonlyMap<string, string>;
  readonly faces: ReadonlyMap<string, JobPerson>;
}> => {
  const jobs = await jobPeople(language);
  return {
    names: new Map(
      jobs.flatMap((job) =>
        job.name === undefined ? [] : [[job.employmentId, job.name] as const],
      ),
    ),
    faces: new Map(jobs.map((job) => [job.employmentId, job] as const)),
  };
};

/** The same jobs as a lookup by employment, built once for a page. */
export const jobLookup = (people: readonly JobPerson[]): ReadonlyMap<string, JobPerson> =>
  new Map(people.map((person) => [person.employmentId, person]));

const UUID = /^[0-9a-fA-F-]{36}$/;
const MISSING_AT_MOST = 50;

interface OneEmployment {
  readonly employment?: EmploymentView;
}

/**
 * The page's jobs, with any the page shows but the list did not hold read one by one (owner test,
 * 13 Dec 2026: corrections and leave requests still showed a long identifier). At most fifty reads,
 * only for identifiers the page actually shows; one the reader may not open stays an identifier.
 */
export const completeJobs = async (
  jobs: ReadonlyMap<string, JobPerson>,
  employmentIds: readonly (string | undefined)[],
  language: Language,
): Promise<ReadonlyMap<string, JobPerson>> => {
  const missing = [
    ...new Set(
      employmentIds.filter(
        (id): id is string => id !== undefined && UUID.test(id) && !jobs.has(id),
      ),
    ),
  ].slice(0, MISSING_AT_MOST);
  if (missing.length === 0) return jobs;
  const [found, photos] = await Promise.all([
    Promise.all(
      missing.map((id) => apiRead<OneEmployment>(`/employments/${encodeURIComponent(id)}`)),
    ),
    photoReferences(),
  ]);
  const all = new Map(jobs);
  for (const answer of found) {
    const employment = answer?.employment;
    if (employment === undefined) continue;
    const name = nameIn(employment.personName, language);
    all.set(employment.employmentId, {
      employmentId: employment.employmentId,
      ...(name === undefined ? {} : { name }),
      number: employment.employmentNumber,
      ended: employment.status === 'ended',
      ...pictureOf(employment, name !== undefined, photos),
    });
  }
  return all;
};

/** Every `employmentId` a page's data holds, at any depth, for `completeJobs`. */
export const employmentIdsIn = (value: unknown, found: string[] = [], depth = 0): string[] => {
  if (depth > 6 || value === null || typeof value !== 'object') return found;
  const entries = Array.isArray(value)
    ? value.map((item) => ['', item] as const)
    : Object.entries(value as Record<string, unknown>);
  for (const [key, inner] of entries) {
    if (key === 'employmentId' && typeof inner === 'string') found.push(inner);
    else employmentIdsIn(inner, found, depth + 1);
  }
  return found;
};
