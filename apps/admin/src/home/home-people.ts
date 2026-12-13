import type { EstablishmentPostureView, OrganizationTree } from '@work/organization/contracts';

import { flatten } from '../organization/structure-data';
import type { Employee } from '../reports/sources';
import { apiRead } from '../shell/api-request';
import { holds, type SessionProfile } from '../shell/session-profile';

/**
 * Home's People panel (owner, 13 Dec 2026): employees, joined and leaving this month, open
 * positions, and how many have no login or no payroll profile. Each count is read only with the
 * permission behind it, and left out (never shown short) when any of its reads failed.
 */

export interface PeopleFacts {
  readonly employees: number;
  readonly joined: number;
  readonly leaving: number;
  /** Approved places nobody fills; absent when the structure could not be read. */
  readonly openPositions?: number;
  /** Working employees with no login; absent unless every batch was read. */
  readonly withoutLogin?: number;
  /** Working employees with no Jordan payroll profile; absent unless every batch was read. */
  readonly withoutPayrollProfile?: number;
}

/** And at most this many units' establishments for "Open positions". */
export const HOME_UNIT_LIMIT = 50;

export const whenHeld = async <TValue>(
  held: boolean,
  read: () => Promise<TValue | undefined>,
): Promise<TValue | undefined> => {
  if (!held) return undefined;
  try {
    return await read();
  } catch {
    return undefined;
  }
};

/** Home asks about at most this many employees, in batches the API accepts (200). */
export const HOME_COVERAGE_LIMIT = 1000;
const COVERAGE_BATCH = 200;

/**
 * How many of these employments the answer leaves out, asking in batches. Undefined when there are
 * too many for Home, or any batch failed: a short count would look complete.
 */
export const missingFrom = async (
  employmentIds: readonly string[],
  ask: (batch: readonly string[]) => Promise<readonly string[] | undefined>,
): Promise<number | undefined> => {
  if (employmentIds.length > HOME_COVERAGE_LIMIT) return undefined;
  const batches: string[][] = [];
  for (let index = 0; index < employmentIds.length; index += COVERAGE_BATCH) {
    batches.push(employmentIds.slice(index, index + COVERAGE_BATCH));
  }
  const answers = await Promise.all(batches.map((batch) => ask(batch)));
  if (answers.some((answer) => answer === undefined)) return undefined;
  const covered = new Set(answers.flatMap((answer) => answer ?? []));
  return employmentIds.filter((id) => !covered.has(id)).length;
};

export const withoutCounts = async (
  profile: SessionProfile | undefined,
  jobs: readonly Employee[],
): Promise<Pick<PeopleFacts, 'withoutLogin' | 'withoutPayrollProfile'>> => {
  const ids = jobs.filter(working).map((job) => job.employmentId);
  const [login, payroll] = await Promise.all([
    whenHeld(holds(profile, 'identity.membership.read'), () =>
      missingFrom(
        ids,
        async (batch) =>
          (
            await apiRead<{ readonly withLogin?: readonly string[] }>(
              `/identity/employments-with-login?employmentIds=${batch.join(',')}`,
            )
          )?.withLogin,
      ),
    ),
    whenHeld(holds(profile, 'payroll.read-result'), () =>
      missingFrom(
        ids,
        async (batch) =>
          (
            await apiRead<{ readonly withProfile?: readonly string[] }>(
              `/payroll/statutory-profiles/JO/coverage?employmentIds=${batch.join(',')}`,
            )
          )?.withProfile,
      ),
    ),
  ]);
  return {
    ...(login === undefined ? {} : { withoutLogin: login }),
    ...(payroll === undefined ? {} : { withoutPayrollProfile: payroll }),
  };
};

const working = (job: Employee): boolean =>
  job.status !== 'ended' && job.status !== 'draft' && job.status !== 'pending_approval';

/** People in numbers, from the jobs the reader may read, this calendar month. */
export const peopleFrom = (jobs: readonly Employee[], today: string): PeopleFacts => {
  const month = today.slice(0, 7);
  return {
    employees: jobs.filter(working).length,
    joined: jobs.filter((job) => working(job) && job.startDate.slice(0, 7) === month).length,
    leaving: jobs.filter((job) => job.endDate !== undefined && job.endDate.slice(0, 7) === month)
      .length,
  };
};

/**
 * Approved places nobody fills, over every unit. Left out (not 0) when there are more units than
 * Home reads or any unit's read failed (review 13 Dec L-1): a short sum would look complete.
 */
export const openPositions = async (): Promise<number | undefined> => {
  const tree = await apiRead<OrganizationTree>('/organization/hierarchy');
  if (tree === undefined) return undefined;
  const units = flatten(tree.roots);
  if (units.length > HOME_UNIT_LIMIT) return undefined;
  const postures = await Promise.all(
    units.map((one) =>
      apiRead<readonly EstablishmentPostureView[]>(
        `/organization/units/${one.node.unit.id}/establishment`,
      ),
    ),
  );
  return openFrom(postures);
};

export const openFrom = (
  postures: readonly (readonly EstablishmentPostureView[] | undefined)[],
): number | undefined =>
  postures.some((one) => one === undefined)
    ? undefined
    : postures.flat().reduce((sum, posture) => sum + Math.max(0, posture?.vacant ?? 0), 0);
