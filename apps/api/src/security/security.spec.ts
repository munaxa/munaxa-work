import 'reflect-metadata';

import type { Server } from 'node:http';

import {
  Controller,
  Get,
  Req,
  UnauthorizedException,
  VERSION_NEUTRAL,
  type INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { loadEnvironment, type Environment } from '@work/config';
import type { NextFunction, Request, Response } from 'express';
import { afterEach, describe, expect, it } from 'vitest';

import { configureApplication } from '../application.setup.js';
import { API_SECURITY_HEADERS, HSTS } from './security-headers.js';
import { SlidingWindowRateLimiter } from './rate-limiter.js';

/**
 * M-5, end to end through the real `configureApplication`: the headers every answer carries, and
 * both rate limits. A stand-in middleware plays the authentication middleware's one part here,
 * putting a principal on the request when the test sends `x-test-user`.
 */

@Controller({ path: 'probe', version: '1' })
class ProbeController {
  @Get()
  public probe(): { ok: true } {
    return { ok: true };
  }

  /** Refuses a caller the stand-in did not sign in, as the real tenant guard does. */
  @Get('private')
  public private(@Req() req: Request): { ok: true } {
    if ((req as Request & { principal?: unknown }).principal === undefined) {
      throw new UnauthorizedException('Not authenticated.');
    }
    return { ok: true };
  }
}

@Controller({ path: 'health', version: VERSION_NEUTRAL })
class HealthProbeController {
  @Get()
  public health(): { ok: true } {
    return { ok: true };
  }
}

const base = {
  APP_NAME: 'munaxa-work-test',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/work',
};

const standInAuthentication = (req: Request, _res: Response, next: NextFunction): void => {
  const user = req.headers['x-test-user'];
  if (typeof user === 'string') {
    Object.assign(req, { principal: { platformUserId: user } });
  }
  next();
};

let application: INestApplication | undefined;

const start = async (environment: Environment): Promise<Server> => {
  const module = await Test.createTestingModule({
    controllers: [ProbeController, HealthProbeController],
  }).compile();
  application = module.createNestApplication({ logger: false });
  configureApplication(application, environment);
  // After the rate-limit middleware, before the guards: where the real authentication sits.
  application.use(standInAuthentication);
  await application.init();
  return application.getHttpServer() as Server;
};

afterEach(async () => {
  await application?.close();
  application = undefined;
});

describe('security headers (M-5)', () => {
  it('sends the API policy and no X-Powered-By', async () => {
    const server = await start(loadEnvironment(base));
    const answer = await request(server).get('/api/v1/probe');

    for (const [name, value] of Object.entries(API_SECURITY_HEADERS)) {
      expect(answer.headers[name]).toBe(value);
    }
    expect(answer.headers['x-powered-by']).toBeUndefined();
    expect(answer.headers['strict-transport-security']).toBeUndefined();
  });

  it('sends them on a 404 as well', async () => {
    const server = await start(loadEnvironment(base));
    const answer = await request(server).get('/api/v1/nowhere');

    expect(answer.status).toBe(404);
    expect(answer.headers['x-frame-options']).toBe('DENY');
    expect(answer.headers['content-security-policy']).toContain("frame-ancestors 'none'");
  });

  it('adds HSTS in production only', async () => {
    const server = await start({ ...loadEnvironment(base), NODE_ENV: 'production' });
    const answer = await request(server).get('/api/v1/probe');

    expect(answer.headers['strict-transport-security']).toBe(HSTS);
  });
});

describe('rate limits (M-5)', () => {
  const limited = (overrides: Record<string, string>): Environment =>
    loadEnvironment({
      ...base,
      RATE_LIMIT_ANONYMOUS_IP_PER_MINUTE: '10',
      RATE_LIMIT_USER_PER_MINUTE: '10',
      ...overrides,
    });

  it('refuses the eleventh anonymous call in a minute with 429 and Retry-After', async () => {
    const server = await start(limited({}));
    for (let i = 0; i < 10; i += 1) {
      expect((await request(server).get('/api/v1/probe')).status).toBe(200);
    }
    const refused = await request(server).get('/api/v1/probe');

    expect(refused.status).toBe(429);
    expect(refused.headers['content-type']).toContain('application/problem+json');
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
    expect(refused.headers['x-frame-options']).toBe('DENY');
  });

  it('never limits the health probe', async () => {
    const server = await start(limited({}));
    for (let i = 0; i < 15; i += 1) {
      expect((await request(server).get('/health')).status).toBe(200);
    }
  });

  it('limits a signed-in person per person, not per address', async () => {
    const server = await start(limited({}));
    for (let i = 0; i < 10; i += 1) {
      const answer = await request(server)
        .get('/api/v1/probe')
        .set('authorization', 'Bearer a')
        .set('x-test-user', 'lina');
      expect(answer.status).toBe(200);
    }
    const lina = await request(server)
      .get('/api/v1/probe')
      .set('authorization', 'Bearer a')
      .set('x-test-user', 'lina');
    const omar = await request(server)
      .get('/api/v1/probe')
      .set('authorization', 'Bearer b')
      .set('x-test-user', 'omar');

    expect(lina.status).toBe(429);
    expect(lina.body).toMatchObject({ status: 429, title: 'Too Many Requests' });
    expect(omar.status).toBe(200);
    expect(omar.headers['ratelimit-remaining']).toBe('9');
  });

  it('does not count credentialed calls against the address', async () => {
    const server = await start(limited({}));
    for (let i = 0; i < 12; i += 1) {
      await request(server)
        .get('/api/v1/probe')
        .set('authorization', 'Bearer x')
        .set('x-test-user', `person-${String(i)}`);
    }
    expect((await request(server).get('/api/v1/probe')).status).toBe(200);
  });

  it('refuses a flood of refused credentials from one address (S-3)', async () => {
    const server = await start(limited({}));
    for (let i = 0; i < 10; i += 1) {
      const junk = await request(server)
        .get('/api/v1/probe/private')
        .set('x-forwarded-for', '203.0.113.9')
        .set('authorization', 'Bearer junk');
      expect(junk.status).toBe(401);
    }
    const refused = await request(server)
      .get('/api/v1/probe/private')
      .set('x-forwarded-for', '203.0.113.9')
      .set('authorization', 'Bearer junk');

    expect(refused.status).toBe(429);
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('does not count accepted credentials as refused ones', async () => {
    const server = await start(limited({ RATE_LIMIT_USER_PER_MINUTE: '100' }));
    for (let i = 0; i < 15; i += 1) {
      const answer = await request(server)
        .get('/api/v1/probe/private')
        .set('x-forwarded-for', '203.0.113.9')
        .set('authorization', 'Bearer good')
        .set('x-test-user', 'lina');
      expect(answer.status).toBe(200);
    }
  });

  it("never lets one website visitor's junk cookie refuse everybody's calls (review H-1)", async () => {
    // Work's websites call inside the network, without X-Forwarded-For, for every visitor at once.
    const server = await start(limited({}));
    for (let i = 0; i < 15; i += 1) {
      const junk = await request(server)
        .get('/api/v1/probe/private')
        .set('authorization', 'Bearer junk');
      expect(junk.status).toBe(401);
    }
    const colleague = await request(server)
      .get('/api/v1/probe/private')
      .set('authorization', 'Bearer good')
      .set('x-test-user', 'lina');

    expect(colleague.status).toBe(200);
  });

  it('keeps refused credentials apart from the no-credential limit', async () => {
    const server = await start(limited({}));
    for (let i = 0; i < 10; i += 1) {
      await request(server)
        .get('/api/v1/probe/private')
        .set('x-forwarded-for', '203.0.113.9')
        .set('authorization', 'Bearer junk');
    }
    expect((await request(server).get('/api/v1/probe')).status).toBe(200);
  });

  it('can be switched off on a developer machine', async () => {
    const server = await start(limited({ RATE_LIMIT_ENABLED: 'false' }));
    for (let i = 0; i < 15; i += 1) {
      expect((await request(server).get('/api/v1/probe')).status).toBe(200);
    }
  });

  it('takes the client address from the trusted proxy only', async () => {
    const server = await start(limited({ TRUST_PROXY_HOPS: '1' }));
    for (let i = 0; i < 10; i += 1) {
      await request(server).get('/api/v1/probe').set('x-forwarded-for', '203.0.113.7');
    }
    const same = await request(server).get('/api/v1/probe').set('x-forwarded-for', '203.0.113.7');
    const other = await request(server).get('/api/v1/probe').set('x-forwarded-for', '203.0.113.8');

    expect(same.status).toBe(429);
    expect(other.status).toBe(200);
  });

  it('ignores a client-supplied X-Forwarded-For when no proxy is trusted', async () => {
    const server = await start(limited({}));
    for (let i = 0; i < 10; i += 1) {
      await request(server)
        .get('/api/v1/probe')
        .set('x-forwarded-for', `198.51.100.${String(i)}`);
    }
    const rotated = await request(server)
      .get('/api/v1/probe')
      .set('x-forwarded-for', '198.51.100.99');

    expect(rotated.status).toBe(429);
  });
});

describe('SlidingWindowRateLimiter', () => {
  it('peeks without counting', () => {
    const limiter = new SlidingWindowRateLimiter();
    for (let i = 0; i < 9; i += 1) limiter.hit('k', 10, 60_000, 0);

    expect(limiter.peek('k', 10, 60_000, 1)).toMatchObject({ allowed: true, remaining: 0 });
    expect(limiter.peek('k', 10, 60_000, 1)).toMatchObject({ allowed: true, remaining: 0 });
    limiter.hit('k', 10, 60_000, 2);
    expect(limiter.peek('k', 10, 60_000, 3)).toMatchObject({ allowed: false, remaining: 0 });
    expect(limiter.peek('unknown', 10, 60_000, 3)).toMatchObject({ allowed: true, remaining: 9 });
  });

  it('carries part of the previous window into the next', () => {
    const limiter = new SlidingWindowRateLimiter();
    for (let i = 0; i < 10; i += 1) limiter.hit('k', 10, 60_000, 0);

    // Half way through the next window, half of the previous ten still count.
    expect(limiter.hit('k', 10, 60_000, 90_000)).toMatchObject({ allowed: true, remaining: 4 });
    // A full window later, none do.
    expect(limiter.hit('k', 10, 60_000, 180_000)).toMatchObject({ allowed: true, remaining: 9 });
  });

  it('drops the least recently used key at its ceiling', () => {
    const limiter = new SlidingWindowRateLimiter(2);
    limiter.hit('a', 10, 60_000, 0);
    limiter.hit('b', 10, 60_000, 0);
    limiter.hit('a', 10, 60_000, 1);
    limiter.hit('c', 10, 60_000, 2);

    expect(limiter.size).toBe(2);
    // `b` was evicted, so it starts over.
    expect(limiter.hit('b', 10, 60_000, 3).remaining).toBe(9);
  });
});
