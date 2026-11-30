import {
  ConflictException,
  HttpException,
  HttpStatus,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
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
/** Overrides the per-person limit's store and clock; tests only. */
export const WORK_ROLES_LIMITER = Symbol('WORK_ROLES_LIMITER');

/**
 * Role administration calls one person may make in a minute. Far above what a person clicking
 * through a screen does, far below a script, and per person in this tenant, so one company's
 * administrator cannot use up the budget Identity gives Work's address for everybody.
 */
export const WORK_ROLE_CALLS_PER_MINUTE = 60;
const WINDOW_MS = 60_000;

export interface WorkRolesLimiter {
  readonly store: RateLimitStore;
  readonly now: () => number;
}

const SHARED: WorkRolesLimiter = { store: new SlidingWindowRateLimiter(10_000), now: Date.now };

/** Identity's identifier grammar; a caller-chosen correlation id outside it is not forwarded. */
const CORRELATION_ID = /^[A-Za-z0-9._:@-]{1,128}$/;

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
export const roleCallFor = (request: Request, limiter: WorkRolesLimiter = SHARED): WorkRoleCall => {
  const bearer = bearerOf(request);
  const context = currentContext();
  const who =
    context !== undefined && 'actor' in context
      ? `${context.tenantId}:${context.actor}`
      : 'anonymous';
  const decision = limiter.store.hit(
    `work-roles:${who}`,
    WORK_ROLE_CALLS_PER_MINUTE,
    WINDOW_MS,
    limiter.now(),
  );
  if (!decision.allowed) {
    throw new HttpException(
      { message: 'Too many role changes. Wait a moment and try again.', code: 'work.rate_limited' },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
  const correlationId = context?.correlationId;
  return {
    bearer,
    ...(correlationId !== undefined && CORRELATION_ID.test(correlationId) ? { correlationId } : {}),
  };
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
 * membership, and what came of it. The correlation id is the one sent to Identity, which puts it
 * on its own audit event, so the two records join. Carries no token and no name.
 */
export const roleChangeLogger =
  (logger = new Logger('WorkRoleAdministration')) =>
  (method: 'PUT' | 'DELETE', membershipId: string, role: string, outcome: string): void => {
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
      }),
    );
  };
