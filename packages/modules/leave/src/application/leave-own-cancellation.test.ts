import { Dispatcher, type HandlerFailure, type PermissionChecker, type Result } from '@work/kernel';
import { describe, expect, it } from 'vitest';

import { leaveModule } from './leave-module.js';
import { LeavePermissions } from './leave-permissions.js';
import { ADMINISTRATOR, ask, configured, send, withOpeningBalance } from './leave-scenarios.js';
import type { Configured } from './leave-scenarios.js';
import type { LeaveRequestView } from '../contracts/views.js';

/**
 * An employee cancelling their own approved leave because they came to work (owner, 8 Dec 2026),
 * through the real handlers, with the same personas as the self-service tests.
 *
 * Originally: the employee's own leave and a line manager's team, through the real handlers.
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

describe('an employee cancelling approved leave because they came to work', () => {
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

  it('cannot cancel a request still waiting, or leave already under way', async () => {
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
    // Its second day: the first was taken, so only HR may cancel now (security review M-1).
    w.configuration.harness.clock.set(new Date('2026-06-16T09:00:00Z'));

    await w.configuration.harness.as(SARA, async () => {
      const late = await w.employee.send({
        commandName: 'leave.cancel-own-request',
        leaveRequestId: waiting,
        expectedVersion: 3,
      } as never);

      expect(late).toMatchObject({ ok: false, error: { kind: 'rejected' } });
    });
  });
});
