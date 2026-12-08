import { describe, expect, it } from 'vitest';

import { ADMINISTRATOR, attempt, configured, type Configured } from './leave-scenarios.js';
import type { ClaimTypeView } from './claim-types.use-case.js';
import type { ClaimView } from './claim-queries.js';
import type { RemoteWorkOnView } from './remote-work-query.js';

/**
 * Work from home is its own request, not a leave type (owner, 8 Dec 2026): asked for a day, ahead
 * of time, decided by the same steps as a claim, and no leave balance moves. Attendance asks only
 * whether a day was approved. Today is 15 June 2026 in these tests.
 */

const SARA = 'user:sara';
const OMAR = 'user:omar';
const RAMI = 'user:rami';

type Outcome = { ok: boolean; value?: unknown; error?: unknown };

const valueOf = <TValue>(result: Outcome): TValue => {
  if (!result.ok) throw new Error(`refused: ${JSON.stringify(result.error)}`);
  return result.value as TValue;
};

interface World {
  readonly configuration: Configured;
  readonly home: ClaimTypeView;
}

const send = (w: { configuration: Configured }, actor: string, command: Record<string, unknown>) =>
  w.configuration.harness.as(actor, () =>
    attempt(w.configuration.harness, command as never),
  ) as Promise<Outcome>;

const ask = (w: World, actor: string, query: Record<string, unknown>) =>
  w.configuration.harness.as(actor, () =>
    w.configuration.harness.dispatcher.ask(query as never),
  ) as Promise<Outcome>;

const world = async (): Promise<World> => {
  const configuration = await configured();
  const { harness } = configuration;
  const omar = harness.employment.addOne();

  harness.audience.employs(SARA, configuration.employmentId);
  harness.audience.employs(OMAR, omar);
  harness.audience.employs(RAMI, harness.employment.addOne());
  harness.audience.reportsTo(configuration.employmentId, omar);
  valueOf(
    await send({ configuration }, ADMINISTRATOR, { commandName: 'leave.add-usual-claim-types' }),
  );

  const types = valueOf<ClaimTypeView[]>(
    await harness.as(SARA, () =>
      harness.dispatcher.ask({ queryName: 'leave.my-claim-types', kind: 'remote_work' } as never),
    ),
  );
  const home = types.find((one) => one.code === 'work-from-home');

  if (home === undefined || types.length !== 1) throw new Error('no work from home type');
  return { configuration, home };
};

const askHome = (w: World, workDate: string) =>
  send(w, SARA, {
    commandName: 'leave.raise-own-claim',
    claimTypeId: w.home.claimTypeId,
    workDate,
    note: 'Waiting for a delivery',
  });

const mine = async (w: World): Promise<ClaimView[]> =>
  valueOf<ClaimView[]>(await ask(w, SARA, { queryName: 'leave.my-claims' }));

const approvedOn = async (w: World, onDate: string): Promise<boolean> =>
  valueOf<RemoteWorkOnView>(
    await ask(w, ADMINISTRATOR, {
      queryName: 'leave.remote-work-on',
      employmentId: w.configuration.employmentId,
      onDate,
    }),
  ).approved;

const decide = (w: World, actor: string, door: string, claim: ClaimView) =>
  send(w, actor, {
    commandName: door,
    claimId: claim.claimId,
    decision: 'approved',
    expectedVersion: claim.version,
  });

describe('work from home', () => {
  it('is asked ahead, decided by the manager then HR, and only then counts', async () => {
    const w = await world();

    expect(w.home.kind).toBe('remote_work');
    valueOf(await askHome(w, '2026-06-18'));

    const [asked] = (await mine(w)) as [ClaimView];

    expect([asked.kind, asked.awaiting, asked.amount, asked.minutes]).toEqual([
      'remote_work',
      'line_manager',
      undefined,
      undefined,
    ]);
    expect(await approvedOn(w, '2026-06-18')).toBe(false);
    valueOf(await decide(w, OMAR, 'leave.decide-team-claim', asked));
    valueOf(await decide(w, RAMI, 'leave.decide-claim', (await mine(w))[0] as ClaimView));
    expect(await approvedOn(w, '2026-06-18')).toBe(true);
    expect(await approvedOn(w, '2026-06-19')).toBe(false);
  });

  it('refuses the same day twice, and a day more than three months ahead', async () => {
    const w = await world();

    valueOf(await askHome(w, '2026-06-18'));
    expect(JSON.stringify(await askHome(w, '2026-06-18'))).toContain('claim_overlaps');
    expect(JSON.stringify(await askHome(w, '2026-10-30'))).toContain('claim_date_invalid');
    valueOf(await askHome(w, '2026-06-12'));
  });
});
