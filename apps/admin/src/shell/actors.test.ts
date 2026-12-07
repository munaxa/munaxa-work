import { afterEach, describe, expect, it, vi } from 'vitest';

import { actorJobs } from './actors';
import type { JobPerson } from './choices';

/**
 * Naming who acted (owner ask 6 Dec 2026): `user:<id>` becomes the person's name and employee
 * number through Identity's job links, in one read; anything else keeps its identifier.
 */

const USER = '0193aaaa-0000-7000-8000-000000000001';
const OTHER = '0193aaaa-0000-7000-8000-000000000002';
const JOB = '01900000-0000-7000-8000-00000000e001';

const jobs = new Map<string, JobPerson>([
  [JOB, { employmentId: JOB, name: 'Layla Haddad', number: 'EMP-2021-000004', ended: false }],
]);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('naming who acted', () => {
  it('asks Identity once for every person and names those with a job', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', (url: string) => {
      asked.push(url);
      return Promise.resolve(
        new Response(
          JSON.stringify([
            { workforceUserId: USER, membershipId: 'm1', employmentId: JOB },
            { workforceUserId: OTHER, membershipId: 'm2' },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );
    });

    const named = await actorJobs(
      [`user:${USER}`, `user:${USER}`, `user:${OTHER}`, 'system:auto'],
      jobs,
    );

    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain(`/identity/user-jobs?workforceUserIds=${USER},${OTHER}`);
    expect(named.get(`user:${USER}`)?.name).toBe('Layla Haddad');
    expect(named.has(`user:${OTHER}`)).toBe(false);
    expect(named.has('system:auto')).toBe(false);
  });

  it("names a member with no job by display name, in the reader's language", async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve(
        new Response(
          JSON.stringify([
            { workforceUserId: USER, membershipId: 'm1', displayName: { en: 'Tamer', ar: 'تامر' } },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      ),
    );

    const named = await actorJobs([`user:${USER}`], jobs, 'ar');

    expect(named.get(`user:${USER}`)?.name).toBe('تامر');
    expect(named.get(`user:${USER}`)?.number).toBe('');
  });

  it('asks nothing when nobody is a person', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);

    expect((await actorJobs(['system:auto', undefined, 'membership:x'], jobs)).size).toBe(0);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
