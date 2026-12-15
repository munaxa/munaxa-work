import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';

import { SlidingWindowRateLimiter } from '../security/rate-limiter.js';

import type { ConnectorCaller } from './connector-answers.js';
import { FingerprintConnectorService } from './fingerprint-connector.service.js';

/** The header the connector sends its key in. Not `Authorization`: that is Platform's to verify. */
export const CONNECTOR_KEY_HEADER = 'x-munaxa-connector-key';

export type ConnectorRequest = Request & { connector?: ConnectorCaller };

/**
 * Per key, on top of the per-address limit (security review L-3): a connector makes a handful of
 * calls every few minutes; the Employees check a few in a row. Far more means a key in the wrong
 * hands, which these limits slow down. Per process, like every in-memory limit here.
 */
const KEY_LIMITS = {
  any: { limit: 120, windowMs: 60_000 },
  numbers: { limit: 60, windowMs: 3_600_000 },
} as const;

/**
 * Checks the connection key before anything else runs, validation included, so a caller without
 * a key learns nothing about the body it sent. The key's company and site ride on the request.
 */
@Injectable()
export class ConnectorKeyGuard implements CanActivate {
  private readonly limiter = new SlidingWindowRateLimiter();

  public constructor(
    @Inject(FingerprintConnectorService) private readonly connector: FingerprintConnectorService,
  ) {}

  private within(caller: ConnectorCaller, path: string): boolean {
    const now = Date.now();
    const any = this.limiter.hit(
      `key:${caller.keyId}`,
      KEY_LIMITS.any.limit,
      KEY_LIMITS.any.windowMs,
      now,
    );
    if (!any.allowed) return false;
    if (!path.endsWith('/numbers')) return true;
    const { limit, windowMs } = KEY_LIMITS.numbers;
    return this.limiter.hit(`numbers:${caller.keyId}`, limit, windowMs, now).allowed;
  }

  public async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<ConnectorRequest>();
    const header = request.headers[CONNECTOR_KEY_HEADER];
    const caller = await this.connector.authenticate(Array.isArray(header) ? header[0] : header);
    if (caller === undefined) throw new UnauthorizedException('Not a usable connection key.');
    if (!this.within(caller, request.path)) {
      throw new HttpException(
        'Too many calls with this connection key.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    request.connector = caller;
    return true;
  }
}

export const callerOf = (request: ConnectorRequest): ConnectorCaller => {
  if (request.connector === undefined) throw new UnauthorizedException();
  return request.connector;
};
