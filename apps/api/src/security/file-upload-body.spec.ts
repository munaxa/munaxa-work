import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';

import { fileUploadBody, uploadPaths } from './file-upload-body.js';

const requestOf = (headers: Record<string, string>, method = 'POST'): Request =>
  ({ method, headers }) as unknown as Request;

const responseOf = () => {
  const response = { status: vi.fn(), type: vi.fn(), json: vi.fn() };
  response.status.mockReturnValue(response);
  response.type.mockReturnValue(response);
  return response;
};

describe('the early upload size check', () => {
  it('is mounted only on the document upload paths', () => {
    expect(uploadPaths('api')).toEqual(['/api/v1/me/leave/documents', '/api/v1/leave/documents']);
  });

  it('passes a body within the limit, and other methods, on without reading them', () => {
    const next = vi.fn<(error?: unknown) => void>();

    fileUploadBody(10)(requestOf({ 'content-length': '10' }), responseOf() as never, next);
    fileUploadBody(10)(requestOf({ 'content-length': '99' }, 'GET'), responseOf() as never, next);
    fileUploadBody(10)(requestOf({}), responseOf() as never, next);

    expect(next).toHaveBeenCalledTimes(3);
  });

  it('answers 413 to a declared body larger than the limit, before anything reads it', () => {
    const response = responseOf();
    const next = vi.fn<(error?: unknown) => void>();

    fileUploadBody(10)(
      requestOf({ 'content-length': '11' }),
      response as unknown as Response,
      next,
    );

    expect(response.status).toHaveBeenCalledWith(413);
    expect(next).not.toHaveBeenCalled();
  });
});
