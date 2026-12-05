import { describe, expect, it } from 'vitest';

import { PushSender } from './push-sender.js';
import type { PushMessage, PushOutcome } from './push-transport.js';

/** ADR-0089: one push per phone, in the phone's language; a dead token is forgotten. */

const logger = { info: () => undefined, warn: () => undefined };

describe('PushSender', () => {
  it('sends to each phone in its own language, and forgets a token Firebase no longer knows', async () => {
    const sent: PushMessage[] = [];
    const dropped: string[] = [];
    const outcomes: Record<string, PushOutcome> = {
      ['t'.repeat(40)]: { delivered: true },
      ['u'.repeat(40)]: { delivered: false, unregistered: true },
    };
    const sender = new PushSender(
      {
        targetsOf: () =>
          Promise.resolve([{ token: 't'.repeat(40), language: 'ar' }, { token: 'u'.repeat(40) }]),
        drop: (token) => {
          dropped.push(token);
          return Promise.resolve();
        },
      },
      {
        name: 'test',
        send: (message) => {
          sent.push(message);
          return Promise.resolve(outcomes[message.token] ?? { delivered: true });
        },
      },
      logger,
    );

    await sender.toPerson('wu-1', 'leave.waiting', 'corr-1');

    expect(sent.map((one) => one.title)).toEqual([
      'طلب إجازة بانتظار موافقتك',
      'Leave request to approve',
    ]);
    expect(sent.every((one) => one.screen === 'approvals')).toBe(true);
    expect(dropped).toEqual(['u'.repeat(40)]);
  });

  it('never throws, whatever fails', async () => {
    const sender = new PushSender(
      { targetsOf: () => Promise.reject(new Error('db down')), drop: () => Promise.resolve() },
      { name: 'test', send: () => Promise.reject(new Error('x')) },
      logger,
    );

    await expect(sender.toPerson('wu-1', 'leave.approved', 'corr-1')).resolves.toBeUndefined();
  });
});
