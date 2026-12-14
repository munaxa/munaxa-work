import {
  HttpException,
  HttpStatus,
  type CanActivate,
  type ExecutionContext,
  type INestApplication,
} from '@nestjs/common';
import type { Environment } from '@work/config';
import type { IdentityRequestContext } from '@work/identity';
import type { NextFunction, Request, Response } from 'express';

import {
  SlidingWindowRateLimiter,
  type RateLimitDecision,
  type RateLimitStore,
} from './rate-limiter.js';

/**
 * API rate limits (M-5): one bucket per signed-in person, one per address for anonymous calls.
 *
 * **Why not per address for everybody.** The Work admin renders on its own server and calls this
 * API from there, carrying each person's credential. Behind it, one address *is* everybody in the
 * company, so an address limit on credentialed calls would let one busy HR team lock out the rest.
 * A credentialed call is therefore limited per person, after authentication has said who that is;
 * an anonymous call, which can only ever be answered 401 or a health probe, is limited per address
 * before anything else runs, so a flood never reaches Identity's introspection.
 *
 * **Health is exempt.** The load balancer and the container probe call it from fixed addresses and
 * a 429 there would read as an unhealthy task and get it replaced.
 */

const WINDOW_MS = 60_000;
/** A refused credential, as a plain number: `response.statusCode` is not typed as the enum. */
const UNAUTHORIZED = 401;
const SESSION_COOKIE = /(?:^|;\s*)(?:__Host-)?mx_session=/;

export interface RateLimitOptions {
  readonly store?: RateLimitStore;
  readonly now?: () => number;
}

const isHealth = (request: Request): boolean =>
  request.path === '/health' || request.path.startsWith('/health/');

/** Whether the request presents something that claims to be a credential. Not whether it is one. */
export const carriesCredential = (request: Request): boolean => {
  const cookie = request.headers.cookie;
  return (
    request.headers.authorization !== undefined ||
    (typeof cookie === 'string' && SESSION_COOKIE.test(cookie))
  );
};

const decisionHeaders = (decision: RateLimitDecision): Record<string, string> => ({
  'ratelimit-limit': String(decision.limit),
  'ratelimit-remaining': String(decision.remaining),
  'ratelimit-reset': String(decision.resetSeconds),
  ...(decision.allowed ? {} : { 'retry-after': String(decision.resetSeconds) }),
});

const TOO_MANY = 'Too many requests. Wait a moment and try again.';

const tooMany = (request: Request, response: Response, decision: RateLimitDecision): void => {
  for (const [name, value] of Object.entries(decisionHeaders(decision))) {
    response.setHeader(name, value);
  }
  response
    .status(HttpStatus.TOO_MANY_REQUESTS)
    .type('application/problem+json')
    .send(
      JSON.stringify({
        type: 'about:blank',
        title: 'Too Many Requests',
        status: HttpStatus.TOO_MANY_REQUESTS,
        detail: TOO_MANY,
        instance: request.originalUrl,
      }),
    );
};

/**
 * Whether the call came in through the load balancer, which always adds `X-Forwarded-For`.
 *
 * Work's own websites call the API inside the network, without it, on behalf of every visitor: by
 * address they are one client, so counting their refused cookies there would let one person's junk
 * cookie refuse everybody's calls through that website (review 14 Dec, H-1). Their calls are
 * limited per user once signed in; a refused one costs what an anonymous page load costs. Nobody
 * outside can reach the API without passing the load balancer.
 */
const cameThroughProxy = (request: Request): boolean =>
  request.headers['x-forwarded-for'] !== undefined;

/**
 * A call that carries a credential. It is not counted against the address, but a refused one is
 * (S-3, 13 Dec 2026 audit): before this, `Authorization: Bearer junk` skipped the address limit
 * for ever and every junk token cost a signature check. A person's expired token is refused a few
 * times at most before the client renews it, far below the limit. Peek, then count once answered:
 * a burst sent at the same instant can pass the peek together (review L-1, accepted: the burst is
 * bounded by what one address can have in flight). Calls from inside the network are left alone
 * (`cameThroughProxy`, review H-1).
 */
const checkRefusedCredentials = (
  {
    store,
    limit,
    now,
  }: {
    readonly store: RateLimitStore;
    readonly limit: number;
    readonly now: () => number;
  },
  request: Request,
  response: Response,
  next: NextFunction,
): void => {
  if (!cameThroughProxy(request)) {
    next();
    return;
  }
  const refusedKey = `refused:${request.ip ?? 'unknown'}`;
  const ahead = store.peek?.(refusedKey, limit, WINDOW_MS, now());
  if (ahead !== undefined && !ahead.allowed) {
    tooMany(request, response, ahead);
    return;
  }
  response.on('finish', () => {
    if (response.statusCode === UNAUTHORIZED) store.hit(refusedKey, limit, WINDOW_MS, now());
  });
  next();
};

/** The anonymous, per-address limit, as plain Express middleware ahead of everything. */
export const anonymousRateLimitMiddleware = (
  environment: Environment,
  options: RateLimitOptions = {},
) => {
  const store = options.store ?? new SlidingWindowRateLimiter();
  const now = options.now ?? Date.now;

  return (request: Request, response: Response, next: NextFunction): void => {
    if (isHealth(request)) {
      next();
      return;
    }
    if (carriesCredential(request)) {
      checkRefusedCredentials(
        { store, limit: environment.RATE_LIMIT_ANONYMOUS_IP_PER_MINUTE, now },
        request,
        response,
        next,
      );
      return;
    }
    // `request.ip` honours TRUST_PROXY_HOPS and nothing else, so a client cannot pick its bucket.
    const decision = store.hit(
      `ip:${request.ip ?? 'unknown'}`,
      environment.RATE_LIMIT_ANONYMOUS_IP_PER_MINUTE,
      WINDOW_MS,
      now(),
    );
    if (decision.allowed) {
      for (const [name, value] of Object.entries(decisionHeaders(decision))) {
        response.setHeader(name, value);
      }
      next();
      return;
    }
    tooMany(request, response, decision);
  };
};

/**
 * The per-person limit, as a global guard. Guards run after every middleware, so the principal
 * the authentication middleware established is already on the request; a request without one is
 * left to the tenant guard, which refuses it.
 */
export class UserRateLimitGuard implements CanActivate {
  readonly #store: RateLimitStore;
  readonly #now: () => number;

  public constructor(
    private readonly environment: Environment,
    options: RateLimitOptions = {},
  ) {
    this.#store = options.store ?? new SlidingWindowRateLimiter();
    this.#now = options.now ?? Date.now;
  }

  public canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;

    const http = context.switchToHttp();
    const request = http.getRequest<Request & IdentityRequestContext>();
    const principal = request.principal;

    if (principal === undefined) return true;

    const decision = this.#store.hit(
      `user:${principal.platformUserId}`,
      this.environment.RATE_LIMIT_USER_PER_MINUTE,
      WINDOW_MS,
      this.#now(),
    );
    const response = http.getResponse<Response>();
    for (const [name, value] of Object.entries(decisionHeaders(decision))) {
      response.setHeader(name, value);
    }
    if (!decision.allowed) throw new HttpException(TOO_MANY, HttpStatus.TOO_MANY_REQUESTS);
    return true;
  }
}

/** Trusts exactly the configured proxies, then installs both limits when they are enabled. */
export const applyRateLimits = (
  application: INestApplication,
  environment: Environment,
  options: RateLimitOptions = {},
): void => {
  const http = application.getHttpAdapter().getInstance() as {
    set?: (setting: string, value: unknown) => void;
  };
  http.set?.('trust proxy', environment.TRUST_PROXY_HOPS);

  if (!environment.RATE_LIMIT_ENABLED) return;

  application.use(anonymousRateLimitMiddleware(environment, options));
  application.useGlobalGuards(new UserRateLimitGuard(environment, options));
};
