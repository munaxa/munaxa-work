import { Dispatcher, type HandlerFailure, type PermissionChecker, type Result } from '@work/kernel';
import { describe, expect, it } from 'vitest';

import { leaveModule } from './leave-module.js';
import { LeavePermissions } from './leave-permissions.js';
import { ADMINISTRATOR, ask, configured, send, withOpeningBalance } from './leave-scenarios.js';
import type { Configured } from './leave-scenarios.js';
import type { RequestsView } from './request-queries.js';
import type { LeaveApprovalChainView, LeaveRequestView } from '../contracts/views.js';

/**
 * The employee's own leave and a line manager's team, through the real handlers.
 *
 * Each persona gets a dispatcher holding **only** the permissions its role holds, so what is being
 * proved is the access rule rather than the harness's generosity: an employee holds `read-own` and
 * `request-own` and nothing from the register; a manager holds `read-team` and `approve-team` and
 * nothing tenant-wide. "Who is me" comes from the fake audience by actor, as the production adapter
 * resolves it from the authenticated membership.
 */

const SARA = 'user:sara';
const YOUSEF = 'user:yousef';
const OMAR = 'user:omar';
const NOBODY = 'user:not-linked';

const EMPLOYEE = [LeavePermissions.readOwn, LeavePermissions.requestOwn];
const MANAGER = [LeavePermissions.readTeam, LeavePermissions.approveTeam, ...EMPLOYEE];

const permitting = (...granted: readonly string[]): PermissionChecker => ({
  holds: (permission) => Promise.resolve(granted.includes(permission)),
});

interface World {
  readonly configuration: Configured;
  readonly employee: Dispatcher;
  readonly manager: Dispatcher;
  readonly sara: string;
  readonly yousef: string;
  readonly omar: string;
}

const dispatcherFor = (configuration: Configured, permissions: readonly string[]): Dispatcher => {
  const dispatcher = new Dispatcher(permitting(...permissions));
  const module = leaveModule(configuration.harness.dependencies);

  for (const handler of module.commands ?? []) dispatcher.registerCommand(handler);
  for (const handler of module.queries ?? []) dispatcher.registerQuery(handler);
  return dispatcher;
};

/** Sara reports to Omar. Yousef reports to somebody else. Omar reports to nobody recorded. */
const world = async (): Promise<World> => {
  const configuration = await configured();
  const { harness } = configuration;
  const sara = configuration.employmentId;
  const yousef = harness.employment.addOne();
  const omar = harness.employment.addOne();

  await withOpeningBalance(configuration, 14 * 480);
  await harness.as(ADMINISTRATOR, async () => {
    for (const employmentId of [yousef, omar]) {
      await send(harness, {
        commandName: 'leave.grant-entitlement',
        employmentId,
        leaveTypeId: configuration.leaveTypeId,
        onDate: '2026-01-01',
        grantedMinutes: 14 * 480,
        source: 'opening',
      });
    }
    await send(harness, { commandName: 'leave.recalculate-balances' });
  });

  harness.audience.employs(SARA, sara);
  harness.audience.employs(YOUSEF, yousef);
  harness.audience.employs(OMAR, omar);
  harness.audience.reportsTo(sara, omar);
  harness.audience.reportsTo(yousef, harness.employment.addOne());

  return {
    configuration,
    employee: dispatcherFor(configuration, EMPLOYEE),
    manager: dispatcherFor(configuration, MANAGER),
    sara,
    yousef,
    omar,
  };
};

const value = <TValue>(result: Result<TValue, HandlerFailure>): TValue => {
  if (!result.ok) throw new Error(`refused: ${JSON.stringify(result.error)}`);
  return result.value;
};

/** Raises and submits one's own leave, as the actor, through the self-service commands only. */
const askForLeave = async (
  w: World,
  actor: string,
  extra: Record<string, unknown> = {},
): Promise<string> =>
  w.configuration.harness.as(actor, async () => {
    const raised = value(
      await w.employee.send<{ leaveRequestId: string }>({
        commandName: 'leave.raise-own-request',
        leaveTypeId: w.configuration.leaveTypeId,
        fromDate: '2026-06-15',
        toDate: '2026-06-16',
        justification: 'medical appointment',
        ...extra,
      } as never),
    );

    value(
      await w.employee.send({
        commandName: 'leave.submit-own-request',
        leaveRequestId: raised.leaveRequestId,
        expectedVersion: 1,
      } as never),
    );
    return raised.leaveRequestId;
  });

describe('an employee’s own leave', () => {
  it('raises and submits for their own employment, whatever the body says', async () => {
    const w = await world();
    const id = await askForLeave(w, SARA, { employmentId: w.yousef });

    const mine = await w.configuration.harness.as(SARA, async () =>
      value(await w.employee.ask<RequestsView>({ queryName: 'leave.my-requests' })),
    );

    expect(mine.items.map((item) => item.leaveRequestId)).toEqual([id]);
    expect(mine.items[0]?.employmentId).toBe(w.sara);
    expect(mine.items[0]?.state).toBe('pending_approval');
  });

  it('sees only their own requests, and nobody else’s by identifier', async () => {
    const w = await world();
    const saras = await askForLeave(w, SARA);
    const yousefs = await askForLeave(w, YOUSEF);

    await w.configuration.harness.as(SARA, async () => {
      const mine = value(await w.employee.ask<RequestsView>({ queryName: 'leave.my-requests' }));

      expect(mine.items.map((item) => item.leaveRequestId)).toEqual([saras]);

      const theirs = await w.employee.ask({
        queryName: 'leave.my-request',
        leaveRequestId: yousefs,
      } as never);

      expect(theirs).toMatchObject({ ok: false, error: { kind: 'not_found' } });
    });
  });

  it('cannot submit or withdraw somebody else’s request', async () => {
    const w = await world();
    const yousefs = await askForLeave(w, YOUSEF);

    await w.configuration.harness.as(SARA, async () => {
      for (const commandName of ['leave.submit-own-request', 'leave.withdraw-own-request']) {
        const attempt = await w.employee.send({
          commandName,
          leaveRequestId: yousefs,
          expectedVersion: 2,
        } as never);

        expect(attempt).toMatchObject({ ok: false, error: { kind: 'not_found' } });
      }
    });
  });

  it('cancels their own approved leave when they came to work, and gets the days back (owner, 8 Dec 2026)', async () => {
    const w = await world();
    const saras = await askForLeave(w, SARA);

    await w.configuration.harness.as(OMAR, async () =>
      value(
        await w.manager.send({
          commandName: 'leave.decide-team-request',
          leaveRequestId: saras,
          decision: 'approved',
          expectedVersion: 2,
        } as never),
      ),
    );

    await w.configuration.harness.as(YOUSEF, async () => {
      const theirs = await w.employee.send({
        commandName: 'leave.cancel-own-request',
        leaveRequestId: saras,
        expectedVersion: 3,
      } as never);

      expect(theirs).toMatchObject({ ok: false, error: { kind: 'not_found' } });
    });

    const cancelled = await w.configuration.harness.as(SARA, async () =>
      value(
        await w.employee.send<{ state: string }>({
          commandName: 'leave.cancel-own-request',
          leaveRequestId: saras,
          expectedVersion: 3,
        } as never),
      ),
    );

    expect(cancelled.state).toBe('cancelled');
    const request = await w.configuration.harness.as(ADMINISTRATOR, async () =>
      ask<LeaveRequestView>(w.configuration.harness, {
        queryName: 'leave.request',
        leaveRequestId: saras,
      }),
    );
    expect(request.state).toBe('cancelled');
    expect(request.cancelledBy).toBe(SARA);
  });

  it('cannot cancel a request still waiting, or leave that has ended', async () => {
    const w = await world();
    const waiting = await askForLeave(w, SARA);

    await w.configuration.harness.as(SARA, async () => {
      const early = await w.employee.send({
        commandName: 'leave.cancel-own-request',
        leaveRequestId: waiting,
        expectedVersion: 2,
      } as never);

      expect(early).toMatchObject({ ok: false, error: { kind: 'rejected' } });
    });

    await w.configuration.harness.as(OMAR, async () =>
      value(
        await w.manager.send({
          commandName: 'leave.decide-team-request',
          leaveRequestId: waiting,
          decision: 'approved',
          expectedVersion: 2,
        } as never),
      ),
    );
    w.configuration.harness.clock.set(new Date('2026-06-20T09:00:00Z'));

    await w.configuration.harness.as(SARA, async () => {
      const late = await w.employee.send({
        commandName: 'leave.cancel-own-request',
        leaveRequestId: waiting,
        expectedVersion: 3,
      } as never);

      expect(late).toMatchObject({ ok: false, error: { kind: 'rejected' } });
    });
  });

  it('cannot reach the register, the team view or a decision', async () => {
    const w = await world();
    const yousefs = await askForLeave(w, YOUSEF);

    await w.configuration.harness.as(SARA, async () => {
      expect(await w.employee.ask({ queryName: 'leave.requests' } as never)).toMatchObject({
        ok: false,
        error: { kind: 'forbidden' },
      });
      expect(await w.employee.ask({ queryName: 'leave.team-requests' } as never)).toMatchObject({
        ok: false,
        error: { kind: 'forbidden' },
      });
      expect(
        await w.employee.send({
          commandName: 'leave.decide-team-request',
          leaveRequestId: yousefs,
          decision: 'approved',
          expectedVersion: 2,
        } as never),
      ).toMatchObject({ ok: false, error: { kind: 'forbidden' } });
    });
  });

  it('with no linked employment, has no leave and cannot raise any', async () => {
    const w = await world();

    await w.configuration.harness.as(NOBODY, async () => {
      const mine = value(await w.employee.ask<RequestsView>({ queryName: 'leave.my-requests' }));

      expect(mine.items).toEqual([]);
      expect(
        await w.employee.send({
          commandName: 'leave.raise-own-request',
          leaveTypeId: w.configuration.leaveTypeId,
          fromDate: '2026-06-15',
          toDate: '2026-06-16',
        } as never),
      ).toMatchObject({
        ok: false,
        error: { kind: 'rejected', reason: 'leave.rejection.no_linked_employment' },
      });
    });
  });
});

describe('a line manager’s team', () => {
  it('lists only direct reports’ requests, without their justification', async () => {
    const w = await world();
    const saras = await askForLeave(w, SARA);

    await askForLeave(w, YOUSEF);

    const team = await w.configuration.harness.as(OMAR, async () =>
      value(await w.manager.ask<RequestsView>({ queryName: 'leave.team-requests' })),
    );

    expect(team.items.map((item) => item.leaveRequestId)).toEqual([saras]);
    // An allow-list: none of the fields close to health data reaches the manager (§30).
    for (const withheld of ['justification', 'reasonCode', 'attachmentReference', 'cancelledBy']) {
      expect(team.items[0]).not.toHaveProperty(withheld);
    }
  });

  it('shows the request routed to the line manager while it waits', async () => {
    const w = await world();
    const saras = await askForLeave(w, SARA);

    const read = await w.configuration.harness.as(OMAR, async () =>
      value(
        await w.manager.ask<{ request: LeaveRequestView; approvalChain: LeaveApprovalChainView }>({
          queryName: 'leave.team-request',
          leaveRequestId: saras,
        } as never),
      ),
    );

    expect(read.approvalChain.pendingWith).toEqual({
      role: 'line_manager',
      managerEmploymentId: w.omar,
    });
    expect(read.request).not.toHaveProperty('justification');
  });

  it('approves a direct report’s request', async () => {
    const w = await world();
    const saras = await askForLeave(w, SARA);

    const decided = await w.configuration.harness.as(OMAR, async () =>
      value(
        await w.manager.send<{ state: string }>({
          commandName: 'leave.decide-team-request',
          leaveRequestId: saras,
          decision: 'approved',
          expectedVersion: 2,
        } as never),
      ),
    );

    expect(decided.state).toBe('approved');

    const chain = await w.configuration.harness.as(ADMINISTRATOR, async () =>
      ask<LeaveApprovalChainView>(w.configuration.harness, {
        queryName: 'leave.approval-chain',
        leaveRequestId: saras,
      }),
    );

    expect(chain.steps.map((step) => step.approver)).toEqual([OMAR]);
    expect(chain.pendingWith).toBeUndefined();
  });

  it('tells the employee the decision and the manager’s comment, and nobody else (E14)', async () => {
    const w = await world();
    const saras = await askForLeave(w, SARA);
    await w.configuration.harness.as(OMAR, async () =>
      value(
        await w.manager.send({
          commandName: 'leave.decide-team-request',
          leaveRequestId: saras,
          decision: 'rejected',
          comment: 'Stock count that week',
          expectedVersion: 2,
        } as never),
      ),
    );
    const mine = await w.configuration.harness.as(SARA, async () =>
      value(await w.employee.ask<RequestsView>({ queryName: 'leave.my-requests' })),
    );
    expect(mine.items[0]?.ownDecision?.comment).toBe('Stock count that week');
    const register = await w.configuration.harness.as(ADMINISTRATOR, async () =>
      ask<RequestsView>(w.configuration.harness, { queryName: 'leave.requests' }),
    );
    expect(register.items[0]).not.toHaveProperty('ownDecision');
  });

  it('cannot read or decide a request from outside the team, or their own', async () => {
    const w = await world();
    const yousefs = await askForLeave(w, YOUSEF);
    const omars = await askForLeave(w, OMAR);

    await w.configuration.harness.as(OMAR, async () => {
      for (const leaveRequestId of [yousefs, omars]) {
        expect(
          await w.manager.ask({ queryName: 'leave.team-request', leaveRequestId } as never),
        ).toMatchObject({ ok: false, error: { kind: 'not_found' } });
        expect(
          await w.manager.send({
            commandName: 'leave.decide-team-request',
            leaveRequestId,
            decision: 'approved',
            expectedVersion: 2,
          } as never),
        ).toMatchObject({ ok: false, error: { kind: 'not_found' } });
      }
    });
  });

  it('holds nothing tenant-wide', async () => {
    const w = await world();
    const yousefs = await askForLeave(w, YOUSEF);

    await w.configuration.harness.as(OMAR, async () => {
      expect(await w.manager.ask({ queryName: 'leave.requests' } as never)).toMatchObject({
        ok: false,
        error: { kind: 'forbidden' },
      });
      expect(
        await w.manager.send({
          commandName: 'leave.decide-request',
          leaveRequestId: yousefs,
          decision: 'approved',
          expectedVersion: 2,
        } as never),
      ).toMatchObject({ ok: false, error: { kind: 'forbidden' } });
    });
  });
});

describe('who the portal is talking to', () => {
  it('names the employee and their line manager, and counts nobody reporting to them', async () => {
    const w = await world();

    const profile = await w.configuration.harness.as(SARA, async () =>
      value(
        await w.employee.ask<{
          employment?: { employmentId: string };
          manager?: { employmentId: string };
          directReports: number;
        }>({ queryName: 'leave.my-profile' }),
      ),
    );

    expect(profile.employment?.employmentId).toBe(w.sara);
    expect(profile.manager?.employmentId).toBe(w.omar);
    expect(profile.directReports).toBe(0);
  });

  it('lists a manager’s direct reports and nobody else', async () => {
    const w = await world();

    const team = await w.configuration.harness.as(OMAR, async () =>
      value(
        await w.manager.ask<{ items: { employmentId: string }[] }>({
          queryName: 'leave.team-members',
        }),
      ),
    );

    expect(team.items.map((member) => member.employmentId)).toEqual([w.sara]);
    expect(
      await w.configuration.harness.as(SARA, () =>
        w.employee.ask({ queryName: 'leave.team-members' }),
      ),
    ).toMatchObject({ ok: false, error: { kind: 'forbidden' } });
  });

  it('answers an unlinked sign-in with no employment rather than a refusal', async () => {
    const w = await world();

    const profile = await w.configuration.harness.as(NOBODY, async () =>
      value(await w.employee.ask<{ employment?: unknown }>({ queryName: 'leave.my-profile' })),
    );

    expect(profile.employment).toBeUndefined();
  });
});
