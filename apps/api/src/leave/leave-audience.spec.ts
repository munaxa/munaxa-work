import { describe, expect, it } from 'vitest';
import {
  currentServiceGrant,
  err,
  runInContext,
  success,
  uuidV7,
  type HandlerFailure,
  type Query,
  type Result,
} from '@work/kernel';

import { LeaveAudienceDirectory } from './leave-audience.js';
import type { Asking } from '../payroll/asking.js';

/**
 * The self-service audience adapter on its own: what it asks, under which grant, and what it does
 * when a module cannot answer.
 *
 * **The two properties that matter for access control are asserted directly.** Every read runs
 * under a grant naming exactly the permission it needs — never a wider set — and every failure
 * answers "nobody", never "everybody". A double that answered `undefined` for an unarranged query
 * would hide a stray read, so an unarranged query raises.
 */

const TENANT = uuidV7();
const MEMBERSHIP = uuidV7();
const OWN = uuidV7();
const REPORT = uuidV7();
const ELSEWHERE = uuidV7();
const MANAGER = uuidV7();

interface Seen {
  readonly queryName: string;
  readonly permits: readonly string[];
  readonly query: Query;
}

type Answer = (query: Query) => Result<unknown, HandlerFailure>;

const answering = (answers: ReadonlyMap<string, Answer>): Asking & { seen: Seen[] } => {
  const seen: Seen[] = [];

  return {
    seen,
    ask: <TResult>(query: Query): Promise<Result<TResult, HandlerFailure>> => {
      seen.push({
        queryName: query.queryName,
        permits: currentServiceGrant()?.permits ?? [],
        query,
      });
      const answer = answers.get(query.queryName);

      if (answer === undefined) throw new Error(`unarranged query ${query.queryName}`);
      return Promise.resolve(answer(query) as Result<TResult, HandlerFailure>);
    },
  };
};

const employmentView = (employmentId: string, managerEmploymentId?: string) => ({
  employmentId,
  employmentNumber: `E-${employmentId.slice(-4)}`,
  personName: { en: 'Name' },
  ...(managerEmploymentId === undefined ? {} : { managerEmploymentId }),
});

const healthy = (): ReadonlyMap<string, Answer> =>
  new Map<string, Answer>([
    ['identity.primary-employment-for-membership', () => success({ employmentId: OWN })],
    [
      'employment.search',
      () =>
        success({
          items: [
            employmentView(REPORT, OWN),
            // Defence in depth: rows the filter should never return are still dropped.
            employmentView(ELSEWHERE, MANAGER),
            employmentView(OWN, OWN),
          ],
        }),
    ],
    [
      'employment.read-employment',
      (query) =>
        success({
          employment: employmentView(
            (query as unknown as { employmentId: string }).employmentId,
            MANAGER,
          ),
        }),
    ],
  ]);

const asMember = <TResult>(work: () => Promise<TResult>, membershipId?: string) =>
  runInContext(
    {
      tenantId: TENANT,
      correlationId: uuidV7(),
      actor: 'user:sara',
      ...(membershipId === undefined ? {} : { membershipId }),
    },
    work,
  );

describe('the self-service audience', () => {
  it('resolves my employment from my membership, under the employment-link grant alone', async () => {
    const asking = answering(healthy());
    const own = await asMember(
      () => new LeaveAudienceDirectory(asking).ownEmployment(),
      MEMBERSHIP,
    );

    expect(own).toBe(OWN);
    expect(asking.seen).toEqual([
      {
        queryName: 'identity.primary-employment-for-membership',
        permits: ['identity.employment-link.read'],
        query: {
          queryName: 'identity.primary-employment-for-membership',
          membershipId: MEMBERSHIP,
        },
      },
    ]);
  });

  it('asks nothing and is nobody without a membership', async () => {
    const asking = answering(healthy());
    const directory = new LeaveAudienceDirectory(asking);

    expect(await asMember(() => directory.ownEmployment())).toBeUndefined();
    expect(await asMember(() => directory.teamEmployments())).toEqual([]);
    expect(asking.seen).toEqual([]);
  });

  it('is my direct reports only, never me and never somebody else’s report', async () => {
    const asking = answering(healthy());
    const team = await asMember(
      () => new LeaveAudienceDirectory(asking).teamEmployments(),
      MEMBERSHIP,
    );

    expect(team).toEqual([REPORT]);
    expect(asking.seen[1]).toMatchObject({
      queryName: 'employment.search',
      permits: ['employment.employment.read'],
      query: { managerEmploymentId: OWN, status: 'active' },
    });
  });

  it('names people with the person-read grant and nothing finer', async () => {
    const asking = answering(healthy());
    const named = await asMember(
      () => new LeaveAudienceDirectory(asking).describe([REPORT]),
      MEMBERSHIP,
    );

    expect(named).toEqual([
      { employmentId: REPORT, employmentNumber: `E-${REPORT.slice(-4)}`, name: { en: 'Name' } },
    ]);
    expect(asking.seen.map((seen) => seen.permits)).toEqual([
      ['employment.employment.read', 'people.person.read'],
    ]);
  });

  it('fails closed when Identity refuses or is down', async () => {
    const refusing = answering(
      new Map<string, Answer>([
        [
          'identity.primary-employment-for-membership',
          () => err({ kind: 'forbidden', permission: 'x' }),
        ],
      ]),
    );
    const throwing = answering(new Map());

    for (const asking of [refusing, throwing]) {
      const directory = new LeaveAudienceDirectory(asking);

      expect(await asMember(() => directory.ownEmployment(), MEMBERSHIP)).toBeUndefined();
      expect(await asMember(() => directory.teamEmployments(), MEMBERSHIP)).toEqual([]);
    }
  });

  it('fails closed when Employment cannot list the team', async () => {
    const asking = answering(
      new Map<string, Answer>([
        ['identity.primary-employment-for-membership', () => success({ employmentId: OWN })],
        ['employment.search', () => err({ kind: 'not_found', resource: 'employment' })],
      ]),
    );

    expect(
      await asMember(() => new LeaveAudienceDirectory(asking).teamEmployments(), MEMBERSHIP),
    ).toEqual([]);
  });

  it('adds the reports of a manager I stand in for today, never my own request', async () => {
    const away = uuidV7();
    const awayJob = uuidV7();
    const theirReport = uuidV7();
    const asking = answering(
      new Map<string, Answer>([
        [
          'identity.primary-employment-for-membership',
          (query) =>
            success({
              employmentId:
                (query as unknown as { membershipId: string }).membershipId === away
                  ? awayJob
                  : OWN,
            }),
        ],
        [
          'identity.active-delegations-for',
          () =>
            success([
              { scope: 'work.approvals', delegatorMembershipId: away },
              { scope: 'something.else', delegatorMembershipId: uuidV7() },
            ]),
        ],
        [
          'employment.search',
          (query) => {
            const manager = (query as unknown as { managerEmploymentId: string })
              .managerEmploymentId;
            return success({
              items:
                manager === awayJob
                  ? [employmentView(theirReport, awayJob), employmentView(OWN, awayJob)]
                  : [employmentView(REPORT, OWN)],
            });
          },
        ],
      ]),
    );

    const team = await asMember(
      () => new LeaveAudienceDirectory(asking).teamEmployments(),
      MEMBERSHIP,
    );

    expect(team).toEqual([REPORT, theirReport]);
    expect(
      asking.seen.find((seen) => seen.queryName === 'identity.active-delegations-for'),
    ).toMatchObject({
      permits: ['identity.delegation.read'],
      query: { delegateMembershipId: MEMBERSHIP },
    });
    expect(asking.seen.filter((seen) => seen.queryName === 'employment.search')).toHaveLength(2);
  });

  it('covers nobody when Identity cannot say who I stand in for', async () => {
    const answers = new Map(healthy());
    answers.set('identity.active-delegations-for', () =>
      err({ kind: 'forbidden', permission: 'x' }),
    );
    const team = await asMember(
      () => new LeaveAudienceDirectory(answering(answers)).teamEmployments(),
      MEMBERSHIP,
    );

    expect(team).toEqual([REPORT]);
  });
});
