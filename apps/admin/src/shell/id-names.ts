'use server';

import { actorJobs } from './actors';
import { jobLookup, jobPeople, type JobPerson } from './choices';
import { isLanguage, type Language } from './locale';

/**
 * Names for the identifiers a screen still shows (owner ask 7 Dec 2026: "search for all display
 * uid and change them with the name"). Modules record who acted as `user:<workforce user>` and
 * name people by job (`employmentId`); a screen that prints either raw is named after it renders.
 *
 * Read as the signed-in person through the same published reads every screen uses (jobs, and
 * Identity's user-jobs), so a reader sees only names they could already open. An identifier that
 * names nobody they may read (a request, a document, a category) is not answered and stays as it is.
 */

const MOST = 200;
const IDENTIFIER =
  /^(?:user:)?[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/u;

const labelOf = (job: JobPerson): string | undefined => {
  const name = job.name?.trim();
  if (name === undefined || name === '') return undefined;
  return job.number === '' ? name : `${name} (${job.number})`;
};

export const namesFor = async (
  identifiers: readonly string[],
  requested: string,
): Promise<Readonly<Record<string, string>>> => {
  const language: Language = isLanguage(requested) ? requested : 'en';
  const wanted = [...new Set(identifiers)].filter((id) => IDENTIFIER.test(id)).slice(0, MOST);
  if (wanted.length === 0) return {};
  const jobs = jobLookup(await jobPeople(language, { photos: false }));
  // A bare identifier that is no job may still be a person: some records keep who decided without
  // the `user:` prefix (owner test 9 Dec, attendance corrections "Decided by").
  const asUser = (id: string): string => (id.startsWith('user:') ? id : `user:${id.toLowerCase()}`);
  const actors = await actorJobs(
    wanted.filter((id) => id.startsWith('user:') || !jobs.has(id.toLowerCase())).map(asUser),
    jobs,
    language,
  );
  const named: Record<string, string> = {};
  for (const id of wanted) {
    const job = id.startsWith('user:')
      ? actors.get(id)
      : (jobs.get(id.toLowerCase()) ?? actors.get(asUser(id)));
    const label = job === undefined ? undefined : labelOf(job);
    if (label !== undefined) named[id] = label;
  }
  return named;
};
