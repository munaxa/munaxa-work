import type { INestApplication } from '@nestjs/common';
import type { Environment } from '@work/config';
import type { NextFunction, Request, Response } from 'express';

/**
 * The early size check on the few routes that take a file (ADR-0086: a document attached to a
 * leave request).
 *
 * The bytes themselves are read by the route, after authentication, the rate limits and the guards
 * have run (security review M-1), so a caller with a made-up credential never has a file buffered.
 * Here, before anything else, a `POST` that declares a body larger than `UPLOAD_MAX_BYTES` is
 * answered 413 without reading it; a body that turns out larger than declared is refused by the
 * route as it reads. Every other route keeps the JSON parser at its default 100 kB.
 */

export const UPLOAD_MAX_BYTES = 5 * 1024 * 1024;

export const uploadPaths = (prefix: string): readonly string[] => [
  `/${prefix}/v1/me/leave/documents`,
  `/${prefix}/v1/leave/documents`,
];

export const fileUploadBody =
  (maxBytes: number = UPLOAD_MAX_BYTES) =>
  (request: Request, response: Response, next: NextFunction): void => {
    const declared = Number(request.headers['content-length'] ?? '0');

    if (request.method !== 'POST' || !Number.isFinite(declared) || declared <= maxBytes) {
      next();
      return;
    }
    response.status(413).type('application/problem+json').json({
      type: 'about:blank',
      title: 'Payload Too Large',
      status: 413,
      detail: 'The file is larger than 5 MB.',
    });
  };

export const applyFileUploadBody = (
  application: INestApplication,
  environment: Environment,
): void => {
  for (const path of uploadPaths(environment.API_PREFIX)) {
    application.use(path, fileUploadBody());
  }
};
