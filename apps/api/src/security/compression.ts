import { gzipSync } from 'node:zlib';

import type { INestApplication } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

/**
 * Gzip for the API's JSON answers (P-5, 13 Dec 2026 audit; measured live on 14 Dec: every answer
 * went out uncompressed, a 15 KB leave list included, and the mobile app reads them over phone data).
 *
 * Deliberately small and dependency-free:
 *
 * - **Only JSON text** (`application/json`, `application/problem+json`) sent through `res.send`,
 *   which is how Nest answers every handler that returns a value. Files, streams and anything else
 *   pass untouched, so a payslip PDF or an export is never compressed twice.
 * - **Only above 1 KB.** Below that the gzip header costs more than it saves.
 * - **Only when the client asks** (`Accept-Encoding: gzip`), and `Vary: Accept-Encoding` always,
 *   so no cache can hand a gzip body to a client that did not ask for one.
 * - **Gzip only, level 6.** Every client Work has (browsers, the portals' server-side fetch, the
 *   Flutter app) reads gzip; Brotli at a useful level costs far more CPU on a 0.25-vCPU task.
 *
 * Compression next to secrets is the BREACH pattern, which needs a request the attacker can make
 * the victim's browser send *with the victim's credential*. The API takes its credential only from
 * the `Authorization` header, never from a cookie, so a cross-site page cannot make such a request.
 */
export const MIN_COMPRESS_BYTES = 1_024;

const COMPRESSIBLE = /^application\/(?:problem\+)?json\b/i;

const acceptsGzip = (request: Request): boolean => {
  const header = request.headers['accept-encoding'];
  const value = Array.isArray(header) ? header.join(',') : (header ?? '');
  return value
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .some((part) => {
      const [coding, ...parameters] = part.split(';').map((piece) => piece.trim());
      if (coding !== 'gzip' && coding !== '*') return false;
      const quality = parameters.find((parameter) => parameter.startsWith('q='));
      return quality === undefined || Number(quality.slice(2)) > 0;
    });
};

const appendVary = (response: Response): void => {
  const existing = response.getHeader('vary');
  const current = Array.isArray(existing) ? existing.join(', ') : String(existing ?? '');
  if (
    current
      .toLowerCase()
      .split(/\s*,\s*/)
      .includes('accept-encoding')
  )
    return;
  response.setHeader('vary', current === '' ? 'Accept-Encoding' : `${current}, Accept-Encoding`);
};

export const compressionMiddleware =
  () =>
  (request: Request, response: Response, next: NextFunction): void => {
    const send = response.send.bind(response);

    const compressed = ((body?: unknown): Response => {
      const type = String(response.getHeader('content-type') ?? '');
      if (typeof body !== 'string' || !COMPRESSIBLE.test(type)) return send(body);

      appendVary(response);
      if (
        !acceptsGzip(request) ||
        response.getHeader('content-encoding') !== undefined ||
        Buffer.byteLength(body) < MIN_COMPRESS_BYTES
      ) {
        return send(body);
      }
      response.setHeader('content-encoding', 'gzip');
      response.removeHeader('content-length');
      return send(gzipSync(body, { level: 6 }));
    }) as Response['send'];
    // Replaced on this one response only; Express's own `send` still writes the bytes.
    Object.assign(response, { send: compressed });
    next();
  };

export const applyCompression = (application: INestApplication): void => {
  application.use(compressionMiddleware());
};
