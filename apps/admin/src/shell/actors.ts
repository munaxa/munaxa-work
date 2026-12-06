import { apiRead } from './api-request';
import type { JobPerson } from './choices';

/**
 * Naming who acted (owner ask 6 Dec 2026). Modules record a person as `user:<workforce user>`;
 * Identity says which job each of them holds in this company, and the page's own list of jobs names
 * it. One read per hundred people, made once for a page; a person Identity does not answer for keeps
 * the identifier, and a reader without the right to read job links sees identifiers as before.
 */

const USER = /^user:([0-9a-fA-F-]{36})$/;
const BATCH = 100;

interface UserJob {
  readonly workforceUserId: string;
  readonly employmentId?: string;
}

export const actorJobs = async (
  actors: readonly (string | undefined)[],
  jobs: ReadonlyMap<string, JobPerson>,
): Promise<ReadonlyMap<string, JobPerson>> => {
  const users = [
    ...new Set(
      actors.flatMap((actor) => {
        const match = actor === undefined ? null : USER.exec(actor);
        return match?.[1] === undefined ? [] : [match[1]];
      }),
    ),
  ];
  if (users.length === 0) return new Map();
  const batches: string[][] = [];
  for (let start = 0; start < users.length; start += BATCH) {
    batches.push(users.slice(start, start + BATCH));
  }
  const answers = await Promise.all(
    batches.map((ids) =>
      apiRead<readonly UserJob[]>(`/identity/user-jobs?workforceUserIds=${ids.join(',')}`),
    ),
  );
  const named = new Map<string, JobPerson>();
  for (const found of answers.flatMap((answer) => answer ?? [])) {
    if (found?.employmentId === undefined) continue;
    const job = jobs.get(found.employmentId);
    if (job !== undefined) named.set(`user:${found.workforceUserId}`, job);
  }
  return named;
};
