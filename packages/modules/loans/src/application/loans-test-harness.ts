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

import type { Repayment } from '../domain/loan.js';
import { inMemoryLoanStore } from './in-memory-stores.js';
import { loansModule } from './loans-module.js';
import { ALL_LOANS_PERMISSIONS } from './loans-permissions.js';

export const TENANT = uuidV7();
export const HR = 'user:loans-hr';
export const TODAY = new Date('2026-12-08T09:00:00Z');

export interface Harness {
  readonly dispatcher: Dispatcher;
  readonly employments: Set<string>;
  /** Payroll's finalized repayments by loan; `unknown` makes Payroll unreachable. */
  readonly repayments: Map<string, Repayment[]>;
  readonly payroll: { unknown: boolean };
  readonly audience: { own?: string };
  /** The order the cancel steps ran in: `lock`, then `repayments`. */
  readonly order: string[];
  as<TResult>(actor: string, work: () => Promise<TResult>): Promise<TResult>;
}

export const harnessFor = (options: { readonly permissions?: readonly string[] } = {}): Harness => {
  const granted = options.permissions ?? ALL_LOANS_PERMISSIONS;
  const permissions: PermissionChecker = {
    holds: (permission) => Promise.resolve(granted.includes(permission)),
  };
  const dispatcher = new Dispatcher(permissions);
  const employments = new Set<string>();
  const repayments = new Map<string, Repayment[]>();
  const payroll = { unknown: false };
  const audience: { own?: string } = {};
  const order: string[] = [];
  const store = inMemoryLoanStore();
  const module = loansModule({
    unitOfWork: new InMemoryUnitOfWork(TENANT),
    loans: {
      ...store,
      holdFinalizeLock: (transaction) => {
        order.push('lock');
        return store.holdFinalizeLock(transaction);
      },
    },
    repayments: {
      repaymentsFor: (loanIds) => {
        order.push('repayments');
        return Promise.resolve(
          payroll.unknown
            ? undefined
            : new Map(loanIds.map((id) => [id, repayments.get(id) ?? []] as const)),
        );
      },
    },
    employments: { exists: (id) => Promise.resolve(employments.has(id)) },
    audience: { ownEmployment: () => Promise.resolve(audience.own) },
    clock: { now: () => TODAY },
  });
  for (const handler of module.commands ?? []) dispatcher.registerCommand(handler);
  for (const handler of module.queries ?? []) dispatcher.registerQuery(handler);

  return {
    dispatcher,
    employments,
    repayments,
    payroll,
    audience,
    order,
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
