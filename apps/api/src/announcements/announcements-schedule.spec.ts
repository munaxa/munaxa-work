import { describe, expect, it } from 'vitest';
import {
  currentContext,
  type ExecutionContext,
  type Transaction,
  type UnitOfWork,
} from '@work/kernel';
import type { Pool } from 'pg';

import type { Integrations } from '../integrations/integrations.js';
import { AnnouncementSchedule } from './announcements-schedule.js';

/** Owner, 8 Dec 2026: planned announcements go out at their minute, not at the next read. */

const TENANT_A = '0193b3a0-0000-7000-8000-00000000000a';
const TENANT_B = '0193b3a0-0000-7000-8000-00000000000b';

interface Harness {
  readonly schedule: AnnouncementSchedule;
  readonly asked: unknown[][];
  readonly contexts: (ExecutionContext | undefined)[];
  readonly statements: string[];
  readonly warnings: Record<string, unknown>[];
  readonly admitted: string[];
}

const harness = (
  tenants: readonly string[] | Error,
  failFor?: string,
  refused?: string,
): Harness => {
  const asked: unknown[][] = [];
  const contexts: (ExecutionContext | undefined)[] = [];
  const statements: string[] = [];
  const warnings: Record<string, unknown>[] = [];
  const admitted: string[] = [];
  const pool = {
    query: (sql: string) => {
      asked.push([sql]);
      return tenants instanceof Error
        ? Promise.reject(tenants)
        : Promise.resolve({ rows: tenants.map((tenant) => ({ tenant_id: tenant })) });
    },
  } as unknown as Pool;
  const unitOfWork: UnitOfWork = {
    execute: <T>(work: (transaction: Transaction) => Promise<T>): Promise<T> => {
      const context = currentContext();
      contexts.push(context);
      const tenantId = context !== undefined && 'tenantId' in context ? context.tenantId : '';
      if (tenantId === failFor) return Promise.reject(new Error('database down'));
      return work({
        tenantId,
        collect: () => undefined,
        execute: <R>(statement: string) => {
          statements.push(statement);
          return Promise.resolve([] as readonly R[]);
        },
      });
    },
  };
  const integrations = {
    push: undefined,
    logger: {
      info: () => undefined,
      warn: (fields: Record<string, unknown>) => {
        warnings.push(fields);
      },
    },
  } as unknown as Integrations;
  return {
    schedule: new AnnouncementSchedule(pool, unitOfWork, integrations, {
      admit: (operation) => {
        admitted.push(operation.name);
        const context = currentContext();
        return context !== undefined && 'tenantId' in context && context.tenantId === refused
          ? Promise.reject(new Error('NotEntitled'))
          : Promise.resolve();
      },
    }),
    asked,
    contexts,
    statements,
    warnings,
    admitted,
  };
};

describe('AnnouncementSchedule', () => {
  it('releases each company with one due, as that company’s machine', async () => {
    const { schedule, asked, contexts, statements, admitted } = harness([TENANT_A, TENANT_B]);

    await schedule.tick();

    expect(asked).toEqual([['select tenant_id from app_announcement_due_tenants()']]);
    expect(admitted).toEqual(['announcements.release-due', 'announcements.release-due']);
    expect(
      contexts.map((context) => context !== undefined && 'tenantId' in context && context.tenantId),
    ).toEqual([TENANT_A, TENANT_B]);
    for (const context of contexts) {
      expect(context).toMatchObject({
        machine: true,
        executionIdentity: 'system:announcements-schedule',
      });
      expect(context).not.toHaveProperty('membershipId');
    }
    expect(statements).toHaveLength(2);
    expect(statements[0]).toContain("state = 'scheduled'");
  });

  it('does nothing when nothing is due', async () => {
    const { schedule, contexts } = harness([]);
    await schedule.tick();
    expect(contexts).toEqual([]);
  });

  it('never throws: one company failing does not stop the next', async () => {
    const { schedule, contexts, warnings } = harness([TENANT_A, TENANT_B], TENANT_A);
    await expect(schedule.tick()).resolves.toBeUndefined();
    expect(contexts).toHaveLength(2);
    expect(warnings).toEqual([
      expect.objectContaining({ outcome: 'failed', step: 'release', error: 'Error' }),
    ]);
  });

  it('sends nothing for a company whose licence refuses writes', async () => {
    const { schedule, contexts, warnings } = harness([TENANT_A, TENANT_B], undefined, TENANT_A);
    await schedule.tick();
    expect(contexts).toHaveLength(1);
    expect(warnings).toEqual([expect.objectContaining({ outcome: 'failed', step: 'release' })]);
  });

  it('logs and carries on when the database cannot be asked', async () => {
    const { schedule, warnings } = harness(new Error('down'));
    await expect(schedule.tick()).resolves.toBeUndefined();
    expect(warnings).toEqual([expect.objectContaining({ outcome: 'failed', step: 'find-due' })]);
  });

  it('does not start a second check while one is still running', async () => {
    const { schedule, asked } = harness([TENANT_A]);
    const first = schedule.tick();
    const second = schedule.tick();
    await Promise.all([first, second]);
    expect(asked).toHaveLength(1);
  });
});
