import { jobPeople, type JobPerson } from '../shell/choices';

import type { Language } from './locale';

/** "Name (employee number)" for each job, or the number alone when the reader may not see names. */
export const jobLabel = (job: JobPerson): string =>
  job.name === undefined ? job.number : `${job.name} (${job.number})`;

/** Every job's label, read once for the page. */
export const jobNames = async (language: Language): Promise<ReadonlyMap<string, string>> =>
  new Map((await jobPeople(language)).map((job) => [job.employmentId, jobLabel(job)]));
