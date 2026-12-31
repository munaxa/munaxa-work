import 'reflect-metadata';

import { UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import type { TransactionalWork, UnitOfWork } from '@work/kernel';
import type { IdentityRequestContext } from '@work/identity';
import { describe, expect, it } from 'vitest';

import { runWithGrants } from '../identity/request-grants.js';

import { SessionProfileController } from './session-profile.controller.js';

/**
 * `GET /api/v1/session/me`: the caller's own name, company, language and grants.
 *
 * The properties: it answers only about the caller (every statement is keyed by their membership or
 * is tenant-wide under row-level security); the grants are exactly the request's own; and a missing
 * name is absent rather than invented.
 */

type Rows = Record<string, readonly Record<string, unknown>[]>;

const fakeUnitOfWork = (rows: Rows, seen: unknown[][] = []): UnitOfWork => ({
  execute: <TResult>(work: TransactionalWork<TResult>): Promise<TResult> =>
    work({
      tenantId: 'tenant-1',
      collect: () => undefined,
      execute: <TRow>(statement: string, parameters: readonly unknown[] = []) => {
        seen.push([...parameters]);
        const key = Object.keys(rows).find((fragment) => statement.includes(fragment));
        return Promise.resolve((key === undefined ? [] : rows[key]) as TRow[]);
      },
    }),
});

const requestFor = (
  membershipId = 'membership-1',
  organisations?: number,
): Request & IdentityRequestContext =>
  ({
    principal: {
      platformUserId: 'user-1',
      platformTenantId: 'org-1',
      issuer: 'test',
      authenticatedAt: new Date(),
      ...(organisations === undefined ? {} : { organisations }),
    },
    membership: {
      tenantId: 'tenant-1',
      membershipId,
      workforceUserId: 'workforce-1',
      platformUserId: 'user-1',
      status: 'active',
    },
  }) as unknown as Request & IdentityRequestContext;

describe('GET /session/me', () => {
  it('answers the request’s own grants, sorted, and nothing more', async () => {
    const controller = new SessionProfileController(fakeUnitOfWork({}));

    const profile = await runWithGrants(new Set(['people.person.read', 'leave.read']), () =>
      controller.me(requestFor()),
    );

    expect(profile.grants).toEqual(['leave.read', 'people.person.read']);
    expect(profile.membershipId).toBe('membership-1');
    expect(profile.tenantId).toBe('tenant-1');
    expect(profile.displayName).toBeUndefined();
    expect(profile.organizationName).toBeUndefined();
  });

  it('says whether the account belongs to several organisations, only when Identity said', async () => {
    const controller = new SessionProfileController(fakeUnitOfWork({}));
    const ask = (organisations?: number) =>
      runWithGrants(new Set<string>(), () =>
        controller.me(requestFor('membership-1', organisations)),
      );

    expect((await ask(2)).severalOrganisations).toBe(true);
    expect((await ask(1)).severalOrganisations).toBe(false);
    expect('severalOrganisations' in (await ask())).toBe(false);
  });

  it('prefers the business display name, then the person behind the primary job', async () => {
    const both = new SessionProfileController(
      fakeUnitOfWork({
        business_profile: [{ name: { en: 'Lina K.', ar: 'لينا' } }],
        employment_link: [{ name: { en: 'Lina Khoury', ar: 'لينا خوري' } }],
      }),
    );
    const personOnly = new SessionProfileController(
      fakeUnitOfWork({ employment_link: [{ name: { en: 'Lina Khoury', ar: 'لينا خوري' } }] }),
    );

    expect((await both.me(requestFor())).displayName).toEqual({ en: 'Lina K.', ar: 'لينا' });
    expect((await personOnly.me(requestFor())).displayName).toEqual({
      en: 'Lina Khoury',
      ar: 'لينا خوري',
    });
  });

  it('names the company from its legal entity, else from its top-level unit', async () => {
    const entity = new SessionProfileController(
      fakeUnitOfWork({
        legal_entity: [{ name: { en: 'Nour Logistics LLC', ar: 'نور للخدمات اللوجستية' } }],
        'from organization_unit u': [{ name: { en: 'Nour', ar: 'نور' } }],
      }),
    );
    const root = new SessionProfileController(
      fakeUnitOfWork({ 'from organization_unit u': [{ name: { en: 'Nour', ar: 'نور' } }] }),
    );

    expect((await entity.me(requestFor())).organizationName?.en).toBe('Nour Logistics LLC');
    expect((await root.me(requestFor())).organizationName).toEqual({ en: 'Nour', ar: 'نور' });
  });

  it('reports the member’s and the tenant’s language when set', async () => {
    const controller = new SessionProfileController(
      fakeUnitOfWork({
        user_preference: [{ language: 'ar' }],
        tenant_settings: [{ language: 'ar-JO' }],
      }),
    );

    const profile = await controller.me(requestFor());

    expect(profile.preferredLanguage).toBe('ar');
    expect(profile.tenantLanguage).toBe('ar-JO');
  });

  it('keys every per-person statement by the caller’s own membership', async () => {
    const seen: unknown[][] = [];
    const controller = new SessionProfileController(fakeUnitOfWork({}, seen));

    await controller.me(requestFor('membership-42'));

    const keyed = seen.filter((parameters) => parameters.length > 0);
    expect(keyed.length).toBe(3);
    for (const parameters of keyed) expect(parameters).toEqual(['membership-42']);
  });

  it('refuses a request that somehow arrives without a membership', async () => {
    const controller = new SessionProfileController(fakeUnitOfWork({}));
    const request = { principal: undefined } as unknown as Request & IdentityRequestContext;

    await expect(controller.me(request)).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
