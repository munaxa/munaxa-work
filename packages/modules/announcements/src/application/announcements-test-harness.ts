import {
  Dispatcher,
  runInContext,
  uuidV7,
  type Command,
  type HandlerFailure,
  type PermissionChecker,
  type Query,
  type Result,
} from '@work/kernel';
import { InMemoryUnitOfWork } from '@work/testing';

import type { AnnouncementRecord } from '../domain/announcement.js';
import { inMemoryAnnouncementStore } from './in-memory-stores.js';
import { announcementsModule } from './announcements-module.js';
import { ALL_ANNOUNCEMENTS_PERMISSIONS } from './announcements-permissions.js';
import type { Reader } from './announcements-ports.js';

export const TENANT = uuidV7();
export const HR = 'user:announcements-hr';
export const START = new Date('2026-12-08T09:00:00Z');

export interface Harness {
  readonly dispatcher: Dispatcher;
  readonly store: ReturnType<typeof inMemoryAnnouncementStore>;
  /** Who "me" is; `undefined` when the caller cannot be placed. */
  readonly me: { reader?: Reader };
  /** Every announcement the phones were told about, in order. */
  readonly pushed: AnnouncementRecord[];
  readonly clock: { now: Date };
  as<TResult>(actor: string, work: () => Promise<TResult>): Promise<TResult>;
}

export const harnessFor = (options: { readonly permissions?: readonly string[] } = {}): Harness => {
  const granted = options.permissions ?? ALL_ANNOUNCEMENTS_PERMISSIONS;
  const permissions: PermissionChecker = {
    holds: (permission) => Promise.resolve(granted.includes(permission)),
  };
  const dispatcher = new Dispatcher(permissions);
  const store = inMemoryAnnouncementStore();
  const me: { reader?: Reader } = {};
  const pushed: AnnouncementRecord[] = [];
  const clock = { now: START };
  const module = announcementsModule({
    unitOfWork: new InMemoryUnitOfWork(TENANT),
    announcements: store,
    audience: {
      reader: () => Promise.resolve(me.reader),
      size: (audience) => Promise.resolve(audience.kind === 'everyone' ? 40 : audience.ids.length),
    },
    push: {
      announce: (announcement) => {
        pushed.push(announcement);
        return Promise.resolve();
      },
    },
    clock: { now: () => clock.now },
  });
  for (const handler of module.commands ?? []) dispatcher.registerCommand(handler);
  for (const handler of module.queries ?? []) dispatcher.registerQuery(handler);

  return {
    dispatcher,
    store,
    me,
    pushed,
    clock,
    as: (actor, work) => runInContext({ tenantId: TENANT, correlationId: uuidV7(), actor }, work),
  };
};

type Sent = Command & Record<string, unknown>;
type Asked = Query & Record<string, unknown>;

export const send = async <TResult>(harness: Harness, command: Sent): Promise<TResult> => {
  const result = await harness.dispatcher.send<TResult>(command);
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result.error)}`);
  return result.value;
};

export const attempt = (
  harness: Harness,
  command: Sent,
): Promise<Result<unknown, HandlerFailure>> => harness.dispatcher.send(command);

export const ask = async <TResult>(harness: Harness, query: Asked): Promise<TResult> => {
  const result = await harness.dispatcher.ask<TResult>(query);
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result.error)}`);
  return result.value;
};
