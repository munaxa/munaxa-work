import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import { ConcurrencyException, NotEntitledException } from '@work/kernel';
import type { Response } from 'express';

import type { CorrelatedRequest } from '../observability/correlation.middleware.js';
import type { MfaWithheldRequest } from '../identity/mfa-sensitive-permissions.js';

/**
 * RFC 9457 Problem Details. Every error leaves the API in this shape, and nothing internal
 * leaves with it: no stack trace, no SQL, no environment detail, no secret.
 *
 * The correlation and request identifiers are included deliberately — they are what turns a
 * support conversation into a log query.
 */
export interface ProblemDetails {
  readonly type: string;
  readonly title: string;
  readonly status: number;
  readonly detail?: string;
  readonly instance: string;
  readonly requestId?: string;
  readonly correlationId?: string;
  readonly errors?: Readonly<Record<string, readonly string[]>>;
  /** For a `402`: the shared licensing contract's reason, so a client can say what to buy. */
  readonly reason?: string;
  /** A stable machine code for a refusal a client acts on, such as `work.mfa_required`. */
  readonly code?: string;
  /** For `work.mfa_required`: where the person goes next, on Identity's origin (ADR-0004). */
  readonly mfa?: { readonly signIn: string; readonly enrol: string };
}

/**
 * The refusal of a permission the person holds but this session may not use without a second
 * factor (H-5, ADR-0081). The client sends the person to sign in again; Identity asks for, or first
 * sets up, two-step verification for a privileged role at sign-in.
 */
export const MFA_REQUIRED_CODE = 'work.mfa_required';
export const MFA_REQUIRED_TYPE = 'https://munaxa.com/problems/work/mfa-required';
const MFA_NEXT_STEPS = {
  signIn: '/api/auth/login?product=work&reason=mfa',
  enrol: '/api/auth/mfa/enroll?product=work',
} as const;
const MFA_REQUIRED_DETAIL =
  'This needs two-step verification. Sign in again and complete two-step verification to continue.';
/** The one wording every module's `handler-result.ts` uses for a missing permission. */
const REQUIRES = /^Requires ([a-z0-9.-]+)\.$/;
const CODE = /^[a-z][a-z0-9_.]{0,63}$/;

const PROBLEM_CONTENT_TYPE = 'application/problem+json';
/** Below this, the client caused it and may see why. At or above it, we did, and may not. */
const SERVER_ERROR_STATUS = 500;
const UNEXPECTED_DETAIL = 'An unexpected error occurred.';

const titleFor = (status: number): string =>
  HttpStatus[status] === undefined
    ? 'Error'
    : String(HttpStatus[status])
        .toLowerCase()
        .split('_')
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');

const detailFrom = (exception: HttpException): string | undefined => {
  const response = exception.getResponse();

  if (typeof response === 'string') return response;
  if (typeof response === 'object' && response !== null && 'message' in response) {
    const { message } = response;
    if (typeof message === 'string') return message;
    if (Array.isArray(message)) return message.join('; ');
  }
  return undefined;
};

/**
 * **A lost optimistic-concurrency race is expected, not internal.** It travels as an exception
 * rather than as a `Result` because a repository cannot know whether its caller wanted to retry,
 * but by the time it reaches the edge the answer is plain: somebody else wrote first, and the
 * client should read again and resend. Answering 500 would tell them to report a bug.
 *
 * **Neither is what the organisation bought.** A licence refusal travels as an exception for the
 * same reason (ADR-0079) and answers 402.
 *
 * Mapped here rather than in each module's `unwrapOrThrow` because this is the one place that
 * turns an escaped exception into a response; a copy per module is a copy that goes missing.
 */
const statusOf = (exception: unknown): number => {
  if (exception instanceof HttpException) return exception.getStatus();
  if (exception instanceof ConcurrencyException) return HttpStatus.CONFLICT;
  if (exception instanceof NotEntitledException) return HttpStatus.PAYMENT_REQUIRED;
  return HttpStatus.INTERNAL_SERVER_ERROR;
};

/** A deliberate exception may name its own machine code (the Identity role proxy does). */
const codeFrom = (exception: unknown): string | undefined => {
  if (!(exception instanceof HttpException)) return undefined;
  const response = exception.getResponse();
  if (typeof response !== 'object' || response === null || !('code' in response)) return undefined;
  const { code } = response;
  return typeof code === 'string' && CODE.test(code) ? code : undefined;
};

/** True when this is a permission refusal for a grant withheld only for want of a second factor. */
const refusedForMfa = (exception: unknown, withheld: ReadonlySet<string> | undefined): boolean => {
  if (!(exception instanceof HttpException) || exception.getStatus() !== 403) return false;
  if (codeFrom(exception) === MFA_REQUIRED_CODE) return true;
  if (withheld === undefined || withheld.size === 0) return false;
  const permission = REQUIRES.exec(detailFrom(exception) ?? '')?.[1];
  return permission !== undefined && withheld.has(permission);
};

const detailOf = (exception: unknown): string | undefined => {
  if (exception instanceof HttpException) return detailFrom(exception);
  if (exception instanceof ConcurrencyException) {
    return 'The record changed since it was read. Read it again and resend.';
  }
  if (exception instanceof NotEntitledException) return exception.message;
  return UNEXPECTED_DETAIL;
};

@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  public catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<CorrelatedRequest & MfaWithheldRequest>();
    const response = context.getResponse<Response>();

    const status = statusOf(exception);
    const notEntitled = exception instanceof NotEntitledException ? exception : undefined;

    // Only a deliberate HttpException carries a message safe to return. Anything else is
    // unexpected, and its detail stays in the log. A stale write is the exception: the client is
    // told the row moved on, and nothing about the row is disclosed in saying so. A licence
    // refusal's message and reason are written for the customer (ADR-0079).
    const mfaRequired = refusedForMfa(exception, request.mfaWithheld);
    const code = mfaRequired ? MFA_REQUIRED_CODE : codeFrom(exception);
    const problem: ProblemDetails = {
      type: mfaRequired ? MFA_REQUIRED_TYPE : 'about:blank',
      title: titleFor(status),
      status,
      detail: mfaRequired ? MFA_REQUIRED_DETAIL : detailOf(exception),
      instance: request.originalUrl,
      requestId: request.requestId,
      correlationId: request.correlationId,
      ...(notEntitled === undefined ? {} : { reason: notEntitled.reason }),
      ...(code === undefined ? {} : { code }),
      ...(mfaRequired ? { mfa: MFA_NEXT_STEPS } : {}),
    };

    if (status >= SERVER_ERROR_STATUS) {
      this.logger.error(
        { err: exception, requestId: problem.requestId, correlationId: problem.correlationId },
        'Unhandled exception',
      );
    }

    response.status(status).type(PROBLEM_CONTENT_TYPE).json(problem);
  }
}
