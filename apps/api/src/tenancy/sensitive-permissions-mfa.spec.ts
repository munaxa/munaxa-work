import { ForbiddenException, type ArgumentsHost } from '@nestjs/common';
import type { Request, Response } from 'express';
import { uuidV7 } from '@work/kernel';
import type { TenantMembershipDirectory } from '@work/identity';
import { describe, expect, it, vi } from 'vitest';

import { ProblemDetailsFilter } from '../errors/problem-details.filter.js';
import type { MfaWithheldRequest } from '../identity/mfa-sensitive-permissions.js';
import { PlatformPermissionChecker } from '../identity/permission-checker.js';
import {
  PlatformTokenAuthenticationPort,
  type AccessTokenVerifier,
} from '../identity/platform-token-authentication.js';
import { currentGrants, currentMfaWithheld } from '../identity/request-grants.js';

import { TenantMiddleware } from './tenant.middleware.js';

/**
 * Two-step verification for sensitive permissions (H-5, ADR-0081), through the real adapter, the
 * real middleware, the real checker and the real error filter: a session whose token does not say
 * `mfa: true` cannot use pay, payroll, identifiers, documents or member administration, whatever
 * role conferred them, and is told why in a way a client can act on.
 */

const TENANT = uuidV7();
const PLATFORM_USER = 'platform-user-mfa';
const directory: TenantMembershipDirectory = {
  activeMembershipsOf: () =>
    Promise.resolve([
      {
        tenantId: TENANT,
        membershipId: uuidV7(),
        workforceUserId: uuidV7(),
        platformUserId: PLATFORM_USER,
        status: 'active',
      },
    ]),
};

const vouchingFor = (claims: Record<string, unknown>): AccessTokenVerifier => ({
  verifyAccessToken: () => ({
    sub: PLATFORM_USER,
    iss: 'https://identity.example.com',
    iat: 1_780_000_000,
    exp: 1_780_000_900,
    tid: 'org-a',
    sid: 'sess-mfa',
    perms: [
      'work:payroll:read',
      'work:payroll:read-own',
      'work:leave:read-team',
      // The salary role, without which `payroll.read` is not held at all (ADR-0088).
      'work:compensation:salary:read',
    ],
    ...claims,
  }),
});

interface Seen {
  readonly payroll: boolean;
  readonly own: boolean;
  readonly grants: readonly string[];
  readonly withheld: readonly string[];
  readonly request: Request & MfaWithheldRequest;
}

const asSession = async (
  claims: Record<string, unknown>,
  requirement?: 'required' | 'off',
): Promise<Seen> => {
  const middleware = new TenantMiddleware(
    new PlatformTokenAuthenticationPort(vouchingFor(claims)),
    directory,
    requirement === undefined ? undefined : { WORK_SENSITIVE_PERMISSIONS_MFA: requirement },
  );
  const request = { headers: { authorization: 'Bearer t' }, correlationId: uuidV7() } as never;
  let seen: Omit<Seen, 'request' | 'payroll' | 'own'> = { grants: [], withheld: [] };
  const checks: Promise<boolean>[] = [];

  await middleware.use(request, {} as Response, () => {
    seen = { grants: [...currentGrants()], withheld: [...currentMfaWithheld()] };
    const checker = new PlatformPermissionChecker();
    checks.push(checker.holds('payroll.read'), checker.holds('payroll.read-own'));
  });
  const [payroll = false, own = false] = await Promise.all(checks);
  return { ...seen, payroll, own, request };
};

const problemFor = (exception: unknown, request: Request): Record<string, unknown> => {
  const json = vi.fn();
  const response = { status: vi.fn(() => response), type: vi.fn(() => response), json };
  const host = {
    switchToHttp: () => ({
      getRequest: () => Object.assign(request, { originalUrl: '/api/v1/payroll/runs' }),
      getResponse: () => response,
    }),
  } as unknown as ArgumentsHost;
  new ProblemDetailsFilter().catch(exception, host);
  return json.mock.calls[0]?.[0] as Record<string, unknown>;
};

describe('a session that did not pass a second factor', () => {
  it('cannot use a sensitive permission it holds, and keeps everything else', async () => {
    for (const claims of [{}, { mfa: false }]) {
      const seen = await asSession(claims);
      expect(seen.payroll).toBe(false);
      expect(seen.own).toBe(true);
      expect(seen.grants).toEqual(['payroll.read-own', 'leave.read-team']);
      expect(seen.withheld).toEqual(['payroll.read', 'compensation.salary.read']);
    }
  });

  it('is refused 403 work.mfa_required, with where to go next', async () => {
    const { request } = await asSession({ mfa: false });
    const problem = problemFor(new ForbiddenException('Requires payroll.read.'), request);

    expect(problem).toMatchObject({
      type: 'https://munaxa.com/problems/work/mfa-required',
      status: 403,
      code: 'work.mfa_required',
      mfa: {
        signIn: '/api/auth/login?product=work&reason=mfa',
        enrol: '/api/auth/mfa/enroll?product=work',
      },
    });
  });

  it('is refused as before for a permission it does not hold at all', async () => {
    const { request } = await asSession({ mfa: false });
    const problem = problemFor(new ForbiddenException('Requires payroll.finalize.'), request);

    expect(problem).toMatchObject({
      type: 'about:blank',
      status: 403,
      detail: 'Requires payroll.finalize.',
    });
    expect(problem).not.toHaveProperty('code');
  });
});

describe('a session that passed a second factor', () => {
  it('uses every grant it holds', async () => {
    const seen = await asSession({ mfa: true });
    expect([seen.payroll, seen.own]).toEqual([true, true]);
    expect(seen.withheld).toEqual([]);
  });
});

describe('a session without the salary role (ADR-0088)', () => {
  const withoutSalaryRole = ['work:payroll:read', 'work:payroll:read-own', 'work:leave:read-team'];

  it('holds no pay permission even after a second factor, and keeps its own payslip', async () => {
    const seen = await asSession({ mfa: true, perms: withoutSalaryRole });
    expect([seen.payroll, seen.own]).toEqual([false, true]);
    expect(seen.grants).toEqual(['payroll.read-own', 'leave.read-team']);
    expect(seen.withheld).toEqual([]);
  });

  it('is not told that a second factor would show it pay', async () => {
    const seen = await asSession({ mfa: false, perms: withoutSalaryRole });
    expect(seen.payroll).toBe(false);
    expect(seen.withheld).toEqual([]);
  });
});

describe('the requirement', () => {
  it('holds when configuration says nothing, and only "off" lifts it', async () => {
    expect((await asSession({ mfa: false }, 'required')).payroll).toBe(false);
    expect((await asSession({ mfa: false }, 'off')).payroll).toBe(true);
  });
});
