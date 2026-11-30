import 'reflect-metadata';

import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { TransactionalWork, UnitOfWork } from '@work/kernel';
import { describe, expect, it } from 'vitest';

import { runWithGrants } from '../identity/request-grants.js';

import {
  DISCLOSURE_AUDIT_PERMISSION,
  IdentifierDisclosuresController,
} from './identifier-disclosures.controller.js';

/**
 * `GET /api/v1/audit/identifier-disclosures` (M-8).
 *
 * The properties: only a holder of `people.identifier.read-value` may read the ledger; the answer
 * never carries a value (the table holds none); names are resolved when known and absent otherwise;
 * and a page is bounded however large a size is asked for.
 */

const fakeUnitOfWork = (
  list: readonly Record<string, unknown>[],
  total: number,
  seen: { statement: string; parameters: readonly unknown[] }[] = [],
): UnitOfWork => ({
  execute: <TResult>(work: TransactionalWork<TResult>): Promise<TResult> =>
    work({
      tenantId: 'tenant-1',
      collect: () => undefined,
      execute: <TRow>(statement: string, parameters: readonly unknown[] = []) => {
        seen.push({ statement, parameters });
        const rows = statement.includes('count(*)') ? [{ total }] : list;
        return Promise.resolve(rows as TRow[]);
      },
    }),
});

const ROW = {
  id: 'd-1',
  person_id: '0190a000-0000-7000-8000-000000000001',
  identifier_type: 'national-id',
  actor: 'user:0190a000-0000-7000-8000-0000000000aa',
  disclosed_at: new Date('2026-11-29T20:00:00Z'),
  person_name: { en: 'Omar Haddad', ar: 'عمر حداد' },
  actor_name: null,
};

const holding = <T>(grants: readonly string[], work: () => Promise<T>): Promise<T> =>
  runWithGrants(new Set(grants), work);

describe('GET /audit/identifier-disclosures', () => {
  it('refuses a reader who may not see identifier values', async () => {
    const controller = new IdentifierDisclosuresController(fakeUnitOfWork([ROW], 1));

    await expect(holding(['people.person.read'], () => controller.list())).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('lists disclosures newest first with names when they are known', async () => {
    const seen: { statement: string; parameters: readonly unknown[] }[] = [];
    const controller = new IdentifierDisclosuresController(fakeUnitOfWork([ROW], 1, seen));

    const page = await holding([DISCLOSURE_AUDIT_PERMISSION], () => controller.list());

    expect(page.total).toBe(1);
    expect(page.items).toEqual([
      {
        disclosureId: 'd-1',
        personId: ROW.person_id,
        personName: { en: 'Omar Haddad', ar: 'عمر حداد' },
        identifierType: 'national-id',
        actor: ROW.actor,
        disclosedAt: '2026-11-29T20:00:00.000Z',
      },
    ]);
    expect(seen[0]?.statement).toContain('order by d.disclosed_at desc');
  });

  it('bounds the page however large a size is asked for', async () => {
    const seen: { statement: string; parameters: readonly unknown[] }[] = [];
    const controller = new IdentifierDisclosuresController(fakeUnitOfWork([], 0, seen));

    const page = await holding([DISCLOSURE_AUDIT_PERMISSION], () =>
      controller.list(undefined, undefined, undefined, '3', '5000'),
    );

    expect(page.size).toBe(100);
    expect(seen[0]?.parameters.slice(3)).toEqual([100, 200]);
  });

  it('refuses a malformed filter instead of passing it to the database', async () => {
    const controller = new IdentifierDisclosuresController(fakeUnitOfWork([], 0));

    await expect(
      holding([DISCLOSURE_AUDIT_PERMISSION], () => controller.list('not-an-id')),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      holding([DISCLOSURE_AUDIT_PERMISSION], () => controller.list(undefined, 'yesterday')),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
