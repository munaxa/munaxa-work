import { Dispatcher, type HandlerFailure, type PermissionChecker, type Result } from '@work/kernel';
import { describe, expect, it } from 'vitest';

import { leaveModule } from './leave-module.js';
import { LeavePermissions } from './leave-permissions.js';
import { ADMINISTRATOR, configured, send, withOpeningBalance } from './leave-scenarios.js';
import type { Configured } from './leave-scenarios.js';
import type { StepQueueView } from './approval-steps.use-case.js';
import type { RequestsView } from './request-queries.js';
import type { LeaveApprovalChainView, LeaveRequestView } from '../contracts/views.js';

/**
 * Ordered approval steps (owner decision, 2 Dec 2026): sick leave goes to the company doctor, then
 * the direct manager, then HR; each decides only through their own door and only in turn.
 */

const SARA = 'user:sara';
const OMAR = 'user:omar';
const DOCTOR = 'user:doctor';
const HR = 'user:hr-officer';

const EMPLOYEE = [LeavePermissions.readOwn, LeavePermissions.requestOwn];
const MANAGER = [LeavePermissions.readTeam, LeavePermissions.approveTeam, ...EMPLOYEE];
const DOCTOR_GRANTS = [LeavePermissions.approveMedical];
const HR_GRANTS = [LeavePermissions.read, LeavePermissions.approve];

const SICK = ['company_doctor', 'line_manager', 'hr'];

const permitting = (...granted: readonly string[]): PermissionChecker => ({
  holds: (permission) => Promise.resolve(granted.includes(permission)),
});

interface World {
  readonly configuration: Configured;
  readonly employee: Dispatcher;
  readonly manager: Dispatcher;
  readonly doctor: Dispatcher;
  readonly hr: Dispatcher;
}

const dispatcherFor = (configuration: Configured, permissions: readonly string[]): Dispatcher => {
  const dispatcher = new Dispatcher(permitting(...permissions));
  const module = leaveModule(configuration.harness.dependencies);

  for (const handler of module.commands ?? []) dispatcher.registerCommand(handler);
  for (const handler of module.queries ?? []) dispatcher.registerQuery(handler);
  return dispatcher;
};

const world = async (approvalSteps: readonly string[] = SICK): Promise<World> => {
  const configuration = await configured({ approvalSteps });
  const { harness } = configuration;
  const omar = harness.employment.addOne();

  await withOpeningBalance(configuration, 14 * 480);
  harness.audience.employs(SARA, configuration.employmentId);
  harness.audience.employs(OMAR, omar);
  harness.audience.reportsTo(configuration.employmentId, omar);

  return {
    configuration,
    employee: dispatcherFor(configuration, EMPLOYEE),
    manager: dispatcherFor(configuration, MANAGER),
    doctor: dispatcherFor(configuration, DOCTOR_GRANTS),
    hr: dispatcherFor(configuration, HR_GRANTS),
  };
};

const value = <TValue>(result: Result<TValue, HandlerFailure>): TValue => {
  if (!result.ok) throw new Error(`refused: ${JSON.stringify(result.error)}`);
  return result.value;
};

const askForLeave = async (w: World): Promise<string> =>
  w.configuration.harness.as(SARA, async () => {
    const raised = value(
      await w.employee.send<{ leaveRequestId: string }>({
        commandName: 'leave.raise-own-request',
        leaveTypeId: w.configuration.leaveTypeId,
        fromDate: '2026-06-15',
        toDate: '2026-06-16',
        justification: 'clinic visit',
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

const decide = (
  w: World,
  who: 'manager' | 'doctor' | 'hr',
  leaveRequestId: string,
  decision: 'approved' | 'rejected',
  expectedVersion: number,
): Promise<Result<{ state: string }, HandlerFailure>> => {
  const actor = { manager: OMAR, doctor: DOCTOR, hr: HR }[who];
  const commandName = {
    manager: 'leave.decide-team-request',
    doctor: 'leave.decide-medical-request',
    hr: 'leave.decide-request',
  }[who];

  return w.configuration.harness.as(actor, () =>
    w[who].send<{ state: string }>({
      commandName,
      leaveRequestId,
      decision,
      expectedVersion,
      ...(who === 'hr' ? { step: 'hr' } : {}),
    } as never),
  );
};

const chainOf = (w: World, leaveRequestId: string): Promise<LeaveApprovalChainView> =>
  w.configuration.harness.as(HR, async () =>
    value(
      await w.hr.ask<LeaveApprovalChainView>({
        queryName: 'leave.approval-chain',
        leaveRequestId,
      } as never),
    ),
  );

describe('ordered approval steps', () => {
  it('goes doctor, then manager, then HR, each only in turn', async () => {
    const w = await world();
    const id = await askForLeave(w);

    expect(JSON.stringify(await decide(w, 'manager', id, 'approved', 2))).toContain(
      'not_your_approval_step',
    );
    expect(JSON.stringify(await decide(w, 'hr', id, 'approved', 2))).toContain(
      'not_your_approval_step',
    );

    const queue = await w.configuration.harness.as(DOCTOR, async () =>
      value(await w.doctor.ask<StepQueueView>({ queryName: 'leave.medical-queue' })),
    );

    expect(queue.items.map((item) => item.request.leaveRequestId)).toEqual([id]);
    expect(queue.items[0]?.request.justification).toBe('clinic visit');

    expect(value(await decide(w, 'doctor', id, 'approved', 2)).state).toBe('pending_approval');
    expect((await chainOf(w, id)).awaiting).toBe('line_manager');

    const team = await w.configuration.harness.as(OMAR, async () =>
      value(await w.manager.ask<RequestsView>({ queryName: 'leave.team-requests' })),
    );

    expect(team.items[0]?.awaiting).toBe('line_manager');
    expect(JSON.stringify(await decide(w, 'doctor', id, 'approved', 3))).toContain('not_found');
    expect(value(await decide(w, 'manager', id, 'approved', 3)).state).toBe('pending_approval');

    const hrQueue = await w.configuration.harness.as(HR, async () =>
      value(await w.hr.ask<StepQueueView>({ queryName: 'leave.hr-queue' })),
    );

    expect(hrQueue.items.map((item) => item.request.leaveRequestId)).toEqual([id]);
    expect(value(await decide(w, 'hr', id, 'approved', 4)).state).toBe('approved');
    expect((await chainOf(w, id)).steps).toHaveLength(3);
  });

  it('shows the employee where her own request stands, step by step, without who decided', async () => {
    const w = await world();
    const id = await askForLeave(w);
    const mine = async (): Promise<LeaveRequestView> =>
      w.configuration.harness.as(SARA, async () =>
        value(
          await w.employee.ask<LeaveRequestView>({
            queryName: 'leave.my-request',
            leaveRequestId: id,
          } as never),
        ),
      );

    expect((await mine()).awaiting).toBe('company_doctor');
    expect((await mine()).stepDecisions).toEqual([]);

    value(await decide(w, 'doctor', id, 'approved', 2));
    value(await decide(w, 'manager', id, 'approved', 3));
    const waiting = await mine();

    expect(waiting.awaiting).toBe('hr');
    expect(waiting.stepDecisions?.map(({ step, decision }) => [step, decision])).toEqual([
      ['company_doctor', 'approved'],
      ['line_manager', 'approved'],
    ]);
    expect(JSON.stringify(waiting.stepDecisions)).not.toContain(OMAR);
    expect(JSON.stringify(waiting.stepDecisions)).not.toContain(DOCTOR);

    value(await decide(w, 'hr', id, 'rejected', 4));
    const ended = await mine();

    expect(ended.awaiting).toBeUndefined();
    expect(ended.stepDecisions?.at(-1)).toMatchObject({ step: 'hr', decision: 'rejected' });
  });

  it('ends at a rejection on any step, and frees the dates to be asked for again', async () => {
    const w = await world();
    const id = await askForLeave(w);

    expect(value(await decide(w, 'doctor', id, 'rejected', 2)).state).toBe('rejected');
    expect(await askForLeave(w)).not.toBe(id);
  });

  it('keeps the doctor out of requests without a doctor step', async () => {
    const w = await world(['line_manager', 'hr']);
    const id = await askForLeave(w);

    expect(JSON.stringify(await decide(w, 'doctor', id, 'approved', 2))).toContain('not_found');
    expect(value(await decide(w, 'manager', id, 'approved', 2)).state).toBe('pending_approval');
    expect(value(await decide(w, 'hr', id, 'approved', 3)).state).toBe('approved');
  });

  it('changes a rule for new requests only', async () => {
    const w = await world(['line_manager', 'hr']);
    const before = await askForLeave(w);

    await w.configuration.harness.as(ADMINISTRATOR, () =>
      send(w.configuration.harness, {
        commandName: 'leave.set-approval-steps',
        leavePolicyId: w.configuration.leavePolicyId,
        approvalSteps: ['hr'],
        expectedVersion: 2,
      }),
    );

    expect((await chainOf(w, before)).approvalSteps).toEqual(['line_manager', 'hr']);
    expect(JSON.stringify(await decide(w, 'hr', before, 'approved', 2))).toContain(
      'not_your_approval_step',
    );
  });

  it('refuses a decider their own leave, even when somebody else raised it for them', async () => {
    const w = await world(['hr']);
    const id = await askForLeave(w);

    // The HR officer holds the same job Sara's request is for (review M-1).
    w.configuration.harness.audience.employs(HR, w.configuration.employmentId);

    const queue = await w.configuration.harness.as(HR, async () =>
      value(await w.hr.ask<StepQueueView>({ queryName: 'leave.hr-queue' })),
    );

    expect(queue.items).toEqual([]);
    expect(JSON.stringify(await decide(w, 'hr', id, 'approved', 2))).toContain(
      'self_approval_not_permitted',
    );
  });

  it('answers as missing to the doctor once the doctor has decided', async () => {
    const w = await world();
    const id = await askForLeave(w);

    expect(value(await decide(w, 'doctor', id, 'approved', 2)).state).toBe('pending_approval');
    expect(JSON.stringify(await decide(w, 'doctor', id, 'approved', 3))).toContain('not_found');
  });

  it('lets the employee take back a request with one step approved but not the last', async () => {
    const w = await world(['line_manager', 'hr']);
    const id = await askForLeave(w);
    const withdraw = (expectedVersion: number) =>
      w.configuration.harness.as(SARA, () =>
        w.employee.send<{ state: string }>({
          commandName: 'leave.withdraw-own-request',
          leaveRequestId: id,
          expectedVersion,
        } as never),
      );

    expect(value(await decide(w, 'manager', id, 'approved', 2)).state).toBe('pending_approval');
    expect(value(await withdraw(3)).state).toBe('withdrawn');
    expect(JSON.stringify(await decide(w, 'hr', id, 'approved', 4))).toContain('not_permitted');
    expect(await askForLeave(w)).not.toBe(id);
  });

  it('refuses a step twice or an unknown step', async () => {
    for (const approvalSteps of [['hr', 'hr'], ['ceo']]) {
      await expect(configured({ approvalSteps })).rejects.toThrow(/approval_step_/);
    }
  });
});
