import {
  ConflictException,
  HttpException,
  HttpStatus,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';

import { currentContext } from '@work/kernel';
import type { Request } from 'express';

import { SlidingWindowRateLimiter, type RateLimitStore } from '../security/rate-limiter.js';

import type { WorkRoleCall } from './work-roles.client.js';

/**
 * What every call on the Work role routes carries beyond the administrator's own token: their
 * share of a per-person limit (review L-1), the correlation id Identity's audit records, and Work's
 * own record of what was asked and answered (review L-5).
 */

export const WORK_ROLES_CLIENT = Symbol('WORK_ROLES_CLIENT');
/** What every Work role route needs. */
export const MANAGE = 'identity.membership.manage';
/**
 * What giving an employee login needs (walkthrough F5): add, resend, withdraw, setup code and
 * employment number. Narrower than `MANAGE`, which an HR officer does not hold; Identity holds the
 * caller to `work-employee` and to accounts holding nothing else.
 */
export const EMPLOYEE_LOGIN = 'identity.employee-login.manage';
/** Overrides the per-person limit's store and clock; tests only. */
export const WORK_ROLES_LIMITER = Symbol('WORK_ROLES_LIMITER');

/**
 * Role administration calls one person may make in a minute. Far above what a person clicking
 * through a screen does, far below a script, and per person in this tenant, so one company's
 * administrator cannot use up the budget Identity gives Work's address for everybody.
 */
export const WORK_ROLE_CALLS_PER_MINUTE = 60;
/**
 * Role READS one person may make in a minute, on their own budget (review 13 Dec L-1): the Users
 * and roles page reads the roles of every member on a page (25) at each load, so reads on the
 * change budget used it up in two or three loads and then refused the next real give or take.
 */
export const WORK_ROLE_READS_PER_MINUTE = 300;

/** Which budget a call spends: a role read, or anything else (changes, logins, invitations). */
export type RoleCallBudget = 'read' | 'change';
const WINDOW_MS = 60_000;

export interface WorkRolesLimiter {
  readonly store: RateLimitStore;
  readonly now: () => number;
}

const SHARED: WorkRolesLimiter = { store: new SlidingWindowRateLimiter(10_000), now: Date.now };

/**
 * The correlation id Identity's audit records for this request: minted by Work, once per request,
 * never the caller's (review N-4). A caller's `x-correlation-id` could otherwise be reused to make
 * unrelated Identity audit events look joined. Work's own log line carries both, so the caller's id
 * still finds the Identity record.
 */
interface IdentityCorrelated {
  identityCorrelationId?: string;
}

export const identityCorrelationOf = (request: Request): string => {
  const marked = request as Request & IdentityCorrelated;
  marked.identityCorrelationId ??= `work:${randomUUID()}`;
  return marked.identityCorrelationId;
};

/** The administrator's own token, exactly as Work's adapter already verified it. */
const bearerOf = (request: Request): string => {
  const header: string | undefined = request.get('authorization');
  const [scheme, value] = header?.split(' ') ?? [];
  if (scheme?.toLowerCase() !== 'bearer' || value === undefined || value === '') {
    throw new UnauthorizedException('A bearer token is required.');
  }
  return value;
};

/** The administrator's call: their token and correlation id, once their share of the limit allows. */
export const roleCallFor = (
  request: Request,
  limiter: WorkRolesLimiter = SHARED,
  budget: RoleCallBudget = 'change',
): WorkRoleCall => {
  const bearer = bearerOf(request);
  const context = currentContext();
  const who =
    context !== undefined && 'actor' in context
      ? `${context.tenantId}:${context.actor}`
      : 'anonymous';
  const decision = limiter.store.hit(
    budget === 'read' ? `work-roles-read:${who}` : `work-roles:${who}`,
    budget === 'read' ? WORK_ROLE_READS_PER_MINUTE : WORK_ROLE_CALLS_PER_MINUTE,
    WINDOW_MS,
    limiter.now(),
  );
  if (!decision.allowed) {
    throw new HttpException(
      { message: 'Too many role changes. Wait a moment and try again.', code: 'work.rate_limited' },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
  return { bearer, correlationId: identityCorrelationOf(request) };
};

/** A role is given only to a membership that may act (review L-4). */
export const memberNotActive = (): HttpException =>
  new ConflictException({
    message: 'This membership is not active, so no role can be given.',
    code: 'work.member_not_active',
  });

/** The Work code an answer carried, for the record. */
export const codeOf = (error: unknown): string => {
  if (!(error instanceof HttpException)) return 'error';
  const body = error.getResponse();
  return typeof body === 'object' && 'code' in body && typeof body.code === 'string'
    ? body.code
    : String(error.getStatus());
};

/**
 * Work's own record of a role change it forwarded: who in which tenant asked, for which
 * membership, and what came of it. `identityCorrelationId` is the one sent to Identity, which
 * puts it on its own audit event, so the two records join; `correlationId` is the caller's.
 * Carries no token and no name.
 */
export const roleChangeLogger =
  (logger = new Logger('WorkRoleAdministration')) =>
  (
    method: 'PUT' | 'DELETE',
    membershipId: string,
    role: string,
    outcome: string,
    identityCorrelationId?: string,
  ): void => {
    const context = currentContext();
    const tenantScoped = context !== undefined && 'tenantId' in context;
    logger.log(
      JSON.stringify({
        event: 'work.role_administration',
        tenantId: tenantScoped ? context.tenantId : undefined,
        actorMembershipId:
          context !== undefined && 'membershipId' in context ? context.membershipId : undefined,
        targetMembershipId: membershipId,
        role,
        action: method === 'PUT' ? 'give' : 'take-away',
        outcome,
        correlationId: context?.correlationId,
        identityCorrelationId,
      }),
    );
  };
