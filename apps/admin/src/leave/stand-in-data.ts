import { apiRead } from '../shell/api-request';
import { jobPeople, type JobPerson } from '../shell/choices';
import type { Language } from '../shell/locale';
import type { StandInView } from './stand-ins';

const CHUNK = 100;

/**
 * Only the people who can take part: a stand-in needs both jobs to be the main job of a Munaxa
 * login (owner, 7 Dec 2026: choosing anybody else was refused after the form was sent). Asked in
 * batches of 100; if Identity cannot answer, everyone stays listed and the API still decides.
 */
export const withLogins = async (people: readonly JobPerson[]): Promise<readonly JobPerson[]> => {
  const live = people.filter((person) => !person.ended);
  const held = new Set<string>();
  for (let start = 0; start < live.length; start += CHUNK) {
    const ids = live.slice(start, start + CHUNK).map((person) => person.employmentId);
    const answer = await apiRead<{ readonly employmentIds?: readonly string[] }>(
      `/identity/approval-covers/candidates?employmentIds=${ids.join(',')}`,
    );
    if (answer?.employmentIds === undefined) return people;
    answer.employmentIds.forEach((id) => held.add(id));
  }
  return live.filter((person) => held.has(person.employmentId));
};

/** Every stand-in, the people they name, and (for a person who may change them) who may take part. */
export const loadStandIns = async (
  language: Language,
  canChange: boolean,
): Promise<{
  readonly covers: readonly StandInView[];
  readonly people: readonly JobPerson[];
  readonly candidates: readonly JobPerson[];
}> => {
  const [covers, people] = await Promise.all([
    apiRead<{ readonly items: readonly StandInView[] }>('/identity/approval-covers'),
    jobPeople(language),
  ]);
  return {
    covers: covers?.items ?? [],
    people,
    candidates: canChange ? await withLogins(people) : [],
  };
};
