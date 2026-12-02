import { EventEmitter } from 'node:events';

import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';

import { fileUploadBody, uploadPaths } from './file-upload-body.js';

/** The raw body of a leave document upload (ADR-0086): collected for files only, and bounded. */

const requestOf = (headers: Record<string, string>, method = 'POST'): Request =>
  Object.assign(new EventEmitter(), { method, headers, destroy: vi.fn() }) as unknown as Request;

const responseOf = () => {
  const response = { status: vi.fn(), type: vi.fn(), json: vi.fn() };
  response.status.mockReturnValue(response);
  response.type.mockReturnValue(response);
  return response;
};

describe('the file upload body', () => {
  it('is mounted only on the document upload paths', () => {
    expect(uploadPaths('api')).toEqual(['/api/v1/me/leave/documents', '/api/v1/leave/documents']);
  });

  it('leaves JSON and other methods to the usual parser', () => {
    const next = vi.fn<(error?: unknown) => void>();

    fileUploadBody(10)(
      requestOf({ 'content-type': 'application/json' }),
      responseOf() as never,
      next,
    );
    fileUploadBody(10)(
      requestOf({ 'content-type': 'application/pdf' }, 'GET'),
      responseOf() as never,
      next,
    );

    expect(next).toHaveBeenCalledTimes(2);
  });

  it('collects a file into the body', () => {
    const request = requestOf({ 'content-type': 'application/pdf' });
    const next = vi.fn<(error?: unknown) => void>();

    fileUploadBody(10)(request, responseOf() as never, next);
    request.emit('data', Buffer.from('%PDF-'));
    request.emit('end');

    expect(next).toHaveBeenCalledOnce();
    expect((request as unknown as { body: Buffer }).body.toString()).toBe('%PDF-');
  });

  it('answers 413 to a body larger than the limit, declared or sent', () => {
    const declared = responseOf();
    const next = vi.fn<(error?: unknown) => void>();

    fileUploadBody(10)(
      requestOf({ 'content-type': 'image/png', 'content-length': '11' }),
      declared as unknown as Response,
      next,
    );
    expect(declared.status).toHaveBeenCalledWith(413);

    const sent = responseOf();
    const request = requestOf({ 'content-type': 'image/png' });

    fileUploadBody(10)(request, sent as unknown as Response, next);
    request.emit('data', Buffer.alloc(11));
    request.emit('end');

    expect(sent.status).toHaveBeenCalledWith(413);
    expect(next).not.toHaveBeenCalled();
  });
});
