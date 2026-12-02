import type { INestApplication } from '@nestjs/common';
import type { Environment } from '@work/config';
import type { NextFunction, Request, Response } from 'express';

/**
 * The raw body of a file upload, on the few routes that take one (ADR-0086: a document attached to
 * a leave request).
 *
 * The JSON parser reads only `application/json` at its default 100 kB, and that stays the rule for
 * everything else. Here, and only for a `POST` to these paths with one of the file types the
 * routes accept, the bytes are collected into `request.body` up to `MAX_BYTES`; a declared or
 * actual body larger than that is answered 413 before anything else reads it. What the bytes are is
 * the route's business: the leave module checks the type again by the file's first bytes.
 */

export const UPLOAD_MAX_BYTES = 5 * 1024 * 1024;

const FILE_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png']);

export const uploadPaths = (prefix: string): readonly string[] => [
  `/${prefix}/v1/me/leave/documents`,
  `/${prefix}/v1/leave/documents`,
];

const mediaTypeOf = (request: Request): string =>
  (request.headers['content-type'] ?? '').split(';')[0]?.trim().toLowerCase() ?? '';

const tooLarge = (response: Response): void => {
  response.status(413).type('application/problem+json').json({
    type: 'about:blank',
    title: 'Payload Too Large',
    status: 413,
    detail: 'The file is larger than 5 MB.',
  });
};

export const fileUploadBody =
  (maxBytes: number = UPLOAD_MAX_BYTES) =>
  (request: Request, response: Response, next: NextFunction): void => {
    if (request.method !== 'POST' || !FILE_TYPES.has(mediaTypeOf(request))) {
      next();
      return;
    }

    const declared = Number(request.headers['content-length'] ?? '0');

    if (Number.isFinite(declared) && declared > maxBytes) {
      tooLarge(response);
      return;
    }

    const chunks: Buffer[] = [];
    let received = 0;
    let refused = false;

    request.on('data', (chunk: Buffer) => {
      if (refused) return;
      received += chunk.byteLength;
      if (received > maxBytes) {
        refused = true;
        tooLarge(response);
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => {
      if (refused) return;
      // The request's body is what this middleware exists to set, as every body parser does.
      Object.assign(request, { body: Buffer.concat(chunks) });
      next();
    });
    request.on('error', (error) => {
      if (!refused) next(error);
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
