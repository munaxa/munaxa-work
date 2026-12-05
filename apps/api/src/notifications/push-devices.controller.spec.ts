import 'reflect-metadata';

import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import type { TransactionalWork, UnitOfWork } from '@work/kernel';
import type { IdentityRequestContext } from '@work/identity';
import { describe, expect, it } from 'vitest';

import { runWithGrants } from '../identity/request-grants.js';

import { PushDevicesController } from './push-devices.controller.js';

/**
 * ADR-0089: a person registers and forgets only their own phone. The membership comes from the
 * request the middleware resolved, never from the body, and the route needs the permission a
 * person holds to choose their own language.
 */

const TOKEN = 'f'.repeat(152);

const recording = () => {
  const statements: { sql: string; parameters: readonly unknown[] }[] = [];
  const unitOfWork: UnitOfWork = {
    execute: <TResult>(work: TransactionalWork<TResult>): Promise<TResult> =>
      work({
        tenantId: 'tenant-1',
        collect: () => undefined,
        execute: <TRow>(sql: string, parameters: readonly unknown[] = []) => {
          statements.push({ sql, parameters });
          return Promise.resolve([] as TRow[]);
        },
      }),
  };
  return { statements, controller: new PushDevicesController(unitOfWork) };
};

const request = (membershipId = 'membership-1'): Request & IdentityRequestContext =>
  ({
    principal: { platformUserId: 'user-1', platformTenantId: 'org-1', issuer: 'test' },
    membership: {
      tenantId: 'tenant-1',
      membershipId,
      workforceUserId: 'workforce-1',
      platformUserId: 'user-1',
      status: 'active',
    },
  }) as unknown as Request & IdentityRequestContext;

const OWN = new Set(['identity.preference.manage']);

describe('/me/push-device', () => {
  it('registers this phone for the caller’s own membership, in the tenant in context', async () => {
    const { controller, statements } = recording();

    await runWithGrants(OWN, () =>
      controller.register(request(), { token: TOKEN, platform: 'android', language: 'ar' }),
    );

    expect(statements[0]?.sql).toContain('insert into push_device');
    expect(statements[0]?.parameters.slice(0, 5)).toEqual([
      'tenant-1',
      'membership-1',
      TOKEN,
      'android',
      'ar',
    ]);
    // The member's phones beyond the most recent ten are forgotten.
    expect(statements[1]?.sql).toContain('delete from push_device');
  });

  it('forgets only the caller’s own phone', async () => {
    const { controller, statements } = recording();

    await runWithGrants(OWN, () => controller.forget(request('membership-2'), { token: TOKEN }));

    expect(statements[0]?.sql).toContain('membership_id = $2 and token = $3');
    expect(statements[0]?.parameters).toEqual(['tenant-1', 'membership-2', TOKEN]);
  });

  it('refuses a caller without the permission, and an unauthenticated one', async () => {
    const { controller, statements } = recording();

    await expect(
      runWithGrants(new Set(), () =>
        controller.register(request(), { token: TOKEN, platform: 'android' }),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      runWithGrants(OWN, () =>
        controller.register({} as Request & IdentityRequestContext, {
          token: TOKEN,
          platform: 'android',
        }),
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(statements).toEqual([]);
  });
});
