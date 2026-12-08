import { describe, expect, it } from 'vitest';
import { err, success, uuidV7, type DomainEvent, type Query } from '@work/kernel';

import type { EmailMessage, EmailTransport } from '../integrations/email-transport.js';

import { LeaveNotifier, deliveriesFor, emailOnRecord } from './leave-notifications.js';

/**
 * New-customer walkthrough E14 (2 Dec 2026): nobody was told anything when leave was asked for or
 * decided. The manager is now emailed when a request waits for them, and the employee when it is
 * approved or rejected, with no business content in the message.
 */

const HIBA_JOB = uuidV7();
const KHALED_JOB = uuidV7();
const HIBA_PERSON = uuidV7();
const KHALED_PERSON = uuidV7();

const answers = (query: Query & Record<string, unknown>): unknown => {
  switch (query.queryName) {
    case 'employment.read-employment':
      return query.employmentId === HIBA_JOB
        ? { employment: { personId: HIBA_PERSON, managerEmploymentId: KHALED_JOB } }
        : { employment: { personId: KHALED_PERSON } };
    case 'identity.active-memberships-for-employment':
      return [{ workforceUserId: query.employmentId === HIBA_JOB ? 'wu-hiba' : 'wu-khaled' }];
    case 'people.read-profile':
      return {
        contacts:
          query.personId === HIBA_PERSON
            ? [
                { channel: 'email', value: 'old@nour.example', effectiveTo: '2020-01-01' },
                { channel: 'email', value: 'hiba@nour.example' },
              ]
            : [],
      };
    default:
      return undefined;
  }
};

const stage = (business: Record<string, string> = {}) => {
  const sent: EmailMessage[] = [];
  const asked: string[] = [];
  const transport: EmailTransport = {
    name: 'test',
    send: (message) => {
      sent.push(message);
      return Promise.resolve({ delivered: true });
    },
  };
  const notifier = new LeaveNotifier(
    {
      ask: <T>(query: Query) => {
        asked.push(query.queryName);
        const value = answers(query as Query & Record<string, unknown>);
        return Promise.resolve(
          value === undefined
            ? err({ kind: 'not_found' as const, resource: 'x' })
            : success(value as T),
        ) as never;
      },
    },
    {
      addressOf: (id) =>
        Promise.resolve(business[id] === undefined ? undefined : { email: business[id] }),
    },
    { transport, publicUrl: 'https://work.example.test' },
    { info: () => undefined, warn: () => undefined },
  );
  return { notifier, sent, asked };
};

const event = (eventName: string, payload: Record<string, unknown>): DomainEvent => ({
  eventId: uuidV7(),
  eventName,
  eventVersion: 1,
  tenantId: uuidV7(),
  occurredAt: new Date(),
  correlationId: uuidV7(),
  actor: 'user:hiba',
  aggregateType: 'leave_request',
  aggregateId: uuidV7(),
  payload,
});

const handle = async (notifier: LeaveNotifier, happened: DomainEvent): Promise<void> => {
  for (const handler of notifier.module().eventHandlers ?? []) {
    if (handler.eventName === happened.eventName) await handler.handle(happened);
  }
};

describe('leave emails (E14)', () => {
  it('tells the line manager a request waits for them, at their business address', async () => {
    const { notifier, sent } = stage({ 'wu-khaled': 'khaled@nour.example' });

    await handle(
      notifier,
      event('leave.request.submitted', { employmentId: HIBA_JOB, fromDate: '2026-12-14' }),
    );

    expect(sent.map((message) => [message.to, message.templateKey])).toEqual([
      ['khaled@nour.example', 'leave.request.submitted'],
    ]);
    expect(sent[0]?.text).toContain('https://work.example.test/team');
    expect(sent[0]?.text).not.toContain('2026-12-14');
  });

  it('waits for the manager’s turn on a rule with steps (doctor first, then manager)', async () => {
    const { notifier, sent } = stage({ 'wu-khaled': 'khaled@nour.example' });
    const job = { employmentId: HIBA_JOB, fromDate: '2026-12-14' };

    await handle(
      notifier,
      event('leave.request.submitted', { ...job, awaiting: 'company_doctor' }),
    );
    expect(sent).toHaveLength(0);

    await handle(
      notifier,
      event('leave.request.step-approved', { ...job, awaiting: 'line_manager' }),
    );
    await handle(notifier, event('leave.request.step-approved', { ...job, awaiting: 'hr' }));
    expect(sent.map((message) => [message.to, message.templateKey])).toEqual([
      ['khaled@nour.example', 'leave.request.submitted'],
    ]);
  });

  it('tells the employee of each decision, at the email on their HR record', async () => {
    const { notifier, sent } = stage();

    await handle(notifier, event('leave.request.approved', { employmentId: HIBA_JOB }));
    await handle(notifier, event('leave.request.rejected', { employmentId: HIBA_JOB }));

    expect(sent.map((message) => [message.to, message.subject])).toEqual([
      ['hiba@nour.example', 'Your leave request was approved'],
      ['hiba@nour.example', 'Your leave request was not approved'],
    ]);
  });

  it('sends nothing, and asks nothing, when this deployment delivers no email', async () => {
    const { asked } = stage();
    const silent = new LeaveNotifier(
      { ask: () => Promise.reject(new Error('not asked')) },
      { addressOf: () => Promise.resolve(undefined) },
      undefined,
      { info: () => undefined, warn: () => undefined },
    );

    await handle(silent, event('leave.request.approved', { employmentId: HIBA_JOB }));

    expect(asked).toEqual([]);
  });

  it('never fails the request when a recipient has no address', async () => {
    const { notifier, sent } = stage();

    await expect(
      handle(notifier, event('leave.request.submitted', { employmentId: HIBA_JOB })),
    ).resolves.toBeUndefined();
    expect(sent).toEqual([]);
  });

  it('picks a current email, primary first', () => {
    expect(
      emailOnRecord([
        { channel: 'mobile', value: '+962790000000' },
        { channel: 'email', value: 'a@x.example' },
        { channel: 'email', value: 'b@x.example', isPrimary: true },
      ]),
    ).toBe('b@x.example');
  });
});

describe('leave and claim push notifications (ADR-0089)', () => {
  const pushStage = () => {
    const pushed: [string, string][] = [];
    const notifier = new LeaveNotifier(
      {
        ask: <T>(query: Query) => {
          const value = answers(query as Query & Record<string, unknown>);
          return Promise.resolve(
            value === undefined
              ? err({ kind: 'not_found' as const, resource: 'x' })
              : success(value as T),
          ) as never;
        },
      },
      { addressOf: () => Promise.resolve(undefined) },
      undefined,
      { info: () => undefined, warn: () => undefined },
      {
        toPerson: (person, key) => {
          pushed.push([person, key]);
          return Promise.resolve();
        },
      },
    );
    return { notifier, pushed };
  };
  const job = { employmentId: HIBA_JOB, fromDate: '2026-12-14' };

  it('tells the manager it waits for them and the employee it was received', async () => {
    const { notifier, pushed } = pushStage();

    await handle(notifier, event('leave.request.submitted', { ...job, awaiting: 'line_manager' }));

    expect(pushed).toEqual([
      ['wu-khaled', 'leave.waiting'],
      ['wu-hiba', 'leave.received'],
    ]);
  });

  it('tells the employee when it moves to the next step, and the manager only on their turn', async () => {
    const { notifier, pushed } = pushStage();

    await handle(notifier, event('leave.request.step-approved', { ...job, awaiting: 'hr' }));
    await handle(
      notifier,
      event('leave.request.step-approved', { ...job, awaiting: 'line_manager' }),
    );

    expect(pushed).toEqual([
      ['wu-hiba', 'leave.next-step'],
      ['wu-khaled', 'leave.waiting'],
      ['wu-hiba', 'leave.next-step'],
    ]);
  });

  it('tells the employee of the decision, for leave and for claims', async () => {
    const { notifier, pushed } = pushStage();

    await handle(notifier, event('leave.request.approved', job));
    await handle(notifier, event('leave.claim.rejected', { employmentId: HIBA_JOB }));

    expect(pushed).toEqual([
      ['wu-hiba', 'leave.approved'],
      ['wu-hiba', 'claim.rejected'],
    ]);
  });

  it('pushes claims like leave, and emails nothing new', () => {
    expect(deliveriesFor('leave.claim.submitted', { awaiting: 'line_manager' })).toEqual([
      { to: 'manager', push: 'claim.waiting' },
      { to: 'employee', push: 'claim.received' },
    ]);
    expect(deliveriesFor('leave.claim.submitted', { awaiting: 'hr' })).toEqual([
      { to: 'employee', push: 'claim.received' },
    ]);
    expect(deliveriesFor('leave.request.cancelled', {})).toEqual([]);
  });

  it('names the claim kind in the push (owner, 8 Dec 2026)', () => {
    expect(
      deliveriesFor('leave.claim.submitted', { awaiting: 'line_manager', kind: 'overtime' }),
    ).toEqual([
      { to: 'manager', push: 'overtime.waiting' },
      { to: 'employee', push: 'overtime.received' },
    ]);
    expect(deliveriesFor('leave.claim.step-approved', { awaiting: 'hr', kind: 'expense' })).toEqual(
      [{ to: 'employee', push: 'expense.next-step' }],
    );
    expect(deliveriesFor('leave.claim.approved', { kind: 'expense' })).toEqual([
      { to: 'employee', push: 'expense.approved' },
    ]);
    expect(deliveriesFor('leave.claim.rejected', { kind: 'overtime' })).toEqual([
      { to: 'employee', push: 'overtime.rejected' },
    ]);
    // Leave is never renamed, and an unknown kind keeps the generic text.
    expect(deliveriesFor('leave.request.approved', { kind: 'overtime' })).toEqual([
      { to: 'employee', email: 'leave.request.approved', push: 'leave.approved' },
    ]);
    expect(deliveriesFor('leave.claim.approved', { kind: 'bonus' })).toEqual([
      { to: 'employee', push: 'claim.approved' },
    ]);
  });

  it('asks nobody when the rule needs no approval (owner, 7 Dec 2026)', () => {
    expect(
      deliveriesFor('leave.request.submitted', { employmentId: HIBA_JOB, needsApproval: false }),
    ).toEqual([]);
  });
});
