'use server';

import type { EmploymentView } from '@work/employment/contracts';
import type { PersonView } from '@work/people/contracts';

import { apiRead } from './api-request';
import { photoAddress } from './person-avatar';
import { isLanguage, type Language } from './locale';

/**
 * The top bar's people search (owner request 3 Dec 2026): type a first or last name, an employee
 * number, a person number or an email address and open the person's job.
 *
 * Two published reads answer it, as the signed-in person, so the API decides what they may find:
 * People's register search (number and names in either language, or an exact email) and
 * Employment's search (employment number and the company's own employee number). A person found by
 * name is then asked for their jobs, so a result opens the job record HR works from rather than the
 * bare person. Nothing is searched here that the caller could not already open on a screen.
 */

export interface PeopleHit {
  readonly key: string;
  readonly name: string;
  /** Employee number and person number, as one quiet line. */
  readonly detail: string;
  /** The job has ended: still found, so HR can open a former employee, but marked. */
  readonly ended: boolean;
  readonly href: string;
  /** The person's picture address, when People holds one the reader may see (16 Dec 2026). */
  readonly photo?: string;
}

const LIMIT = 8;
const SHORTEST = 2;
const LONGEST = 80;

interface Paged<TItem> {
  readonly items: readonly TItem[];
}

const itemsOf = <TItem>(answer: Paged<TItem> | undefined): readonly TItem[] => answer?.items ?? [];

const nameIn = (
  name:
    { readonly en?: string; readonly ar?: string } | Readonly<Record<string, string>> | undefined,
  language: Language,
): string | undefined => {
  if (name === undefined) return undefined;
  const record = name as Readonly<Record<string, string | undefined>>;
  const chosen = record[language]?.trim() || record[language === 'ar' ? 'en' : 'ar']?.trim();
  return chosen === undefined || chosen === '' ? undefined : chosen;
};

const jobHref = (employmentId: string, language: Language): string =>
  `/employment/${encodeURIComponent(employmentId)}?lang=${language}`;

const personHref = (personId: string, language: Language): string =>
  `/people/${encodeURIComponent(personId)}?lang=${language}`;

const jobHit = (
  job: EmploymentView,
  language: Language,
  person: PersonView | undefined,
): PeopleHit => {
  const name = nameIn(job.personName, language) ?? nameIn(person?.legalName, language);
  const numbers = [job.employmentNumber, job.externalEmployeeNumber, person?.personNumber].filter(
    (value): value is string => value !== undefined && value !== '',
  );
  const photo = photoAddress(person?.personId, person?.photoDocumentId);
  return {
    key: `job:${job.employmentId}`,
    name: name ?? job.employmentNumber,
    detail: numbers.join(' · '),
    ended: job.status === 'ended',
    href: jobHref(job.employmentId, language),
    ...(photo === undefined ? {} : { photo }),
  };
};

const personHit = (person: PersonView, language: Language): PeopleHit => {
  const photo = photoAddress(person.personId, person.photoDocumentId);
  return {
    key: `person:${person.personId}`,
    name: nameIn(person.legalName, language) ?? person.personNumber,
    detail: person.personNumber,
    ended: false,
    href: personHref(person.personId, language),
    ...(photo === undefined ? {} : { photo }),
  };
};

/** The people the term names: by number or name, or by exact email when it looks like one. */
const peopleFor = async (term: string): Promise<readonly PersonView[]> => {
  const filter = term.includes('@')
    ? `contactValue=${encodeURIComponent(term)}`
    : `term=${encodeURIComponent(term)}`;
  return itemsOf(await apiRead<Paged<PersonView>>(`/people?${filter}&page=1&size=${LIMIT}`));
};

const jobsOfPerson = async (personId: string): Promise<readonly EmploymentView[]> =>
  itemsOf(
    await apiRead<Paged<EmploymentView>>(
      `/employments?personId=${encodeURIComponent(personId)}&page=1&size=5`,
    ),
  );

/** A current job first, then the most recent one: the job HR means when they type a name. */
const byCurrent = (left: EmploymentView, right: EmploymentView): number =>
  Number(left.status === 'ended') - Number(right.status === 'ended') ||
  right.startDate.localeCompare(left.startDate);

/**
 * Searches people and jobs for the top bar. An answer the API refused is simply no results: the
 * search never says more than the screens behind it would.
 */
export const searchPeople = async (
  query: unknown,
  requestedLanguage: unknown,
): Promise<readonly PeopleHit[]> => {
  if (typeof query !== 'string') return [];
  const term = query.trim().slice(0, LONGEST);
  if (term.length < SHORTEST) return [];
  const language: Language =
    typeof requestedLanguage === 'string' && isLanguage(requestedLanguage)
      ? requestedLanguage
      : 'en';

  const [people, jobsByNumber] = await Promise.all([
    peopleFor(term),
    term.includes('@')
      ? Promise.resolve([])
      : apiRead<Paged<EmploymentView>>(
          `/employments?term=${encodeURIComponent(term)}&page=1&size=${LIMIT}`,
        ).then(itemsOf),
  ]);
  const jobsOfPeople = await Promise.all(
    people.map(async (person) => jobsOfPerson(person.personId)),
  );

  const hits = new Map<string, PeopleHit>();
  for (const job of jobsByNumber) hits.set(job.employmentId, jobHit(job, language, undefined));
  people.forEach((person, index) => {
    const jobs = [...(jobsOfPeople[index] ?? [])].sort(byCurrent);
    if (jobs.length === 0) {
      hits.set(person.personId, personHit(person, language));
      return;
    }
    for (const job of jobs.slice(0, 2)) {
      if (!hits.has(job.employmentId)) hits.set(job.employmentId, jobHit(job, language, person));
    }
  });
  return [...hits.values()].slice(0, LIMIT);
};
