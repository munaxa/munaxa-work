import type { IncomingMessage } from 'node:http';

import {
  BadRequestException,
  HttpException,
  HttpStatus,
  PayloadTooLargeException,
  StreamableFile,
} from '@nestjs/common';
import type { Query } from '@work/kernel';

import type { LeaveAttachmentDownload } from '../application/attachment.use-case.js';

import { unwrapOrThrow } from './handler-result.js';
import type { LeaveDispatcher } from './leave-dispatcher.js';

/** What the document routes share: the accepted types, the upload's name and bytes, the download. */

export const FILE_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];

export const nameOf = (header: string | undefined): string => {
  try {
    return decodeURIComponent(header ?? '').slice(0, 200);
  } catch {
    return '';
  }
};

export const UPLOAD_MAX_BYTES = 5 * 1024 * 1024;

/** Uploads read at once by this process; more wait for a moment (review M-1). */
export const UPLOADS_AT_ONCE = 8;

let reading = 0;

/** An upload slower than this gives its slot back (review N-2). */
export const UPLOAD_READ_MS = 60_000;

const collect = (request: IncomingMessage, maxBytes: number, timeoutMs: number): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let received = 0;
    let settled = false;
    const settle = (finish: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      finish();
    };
    const fail = (error: Error): void => {
      settle(() => {
        request.destroy();
        reject(error);
      });
    };
    const timer = setTimeout(() => {
      fail(new HttpException('The upload took too long.', HttpStatus.REQUEST_TIMEOUT));
    }, timeoutMs);

    request.on('data', (chunk: Buffer) => {
      received += chunk.byteLength;
      if (received > maxBytes) {
        fail(new PayloadTooLargeException('The file is larger than 5 MB.'));
        return;
      }
      if (!settled) chunks.push(chunk);
    });
    request.on('end', () => {
      settle(() => {
        resolve(Buffer.concat(chunks));
      });
    });
    request.on('error', fail);
    // A dropped connection may close without an error; its slot must come back (review N-1).
    request.on('close', () => {
      fail(new BadRequestException('The upload was interrupted.'));
    });
  });

/**
 * The file in the body of an upload, read only here: after authentication, the rate limits and
 * the guards have run, so a caller without a valid session never gets bytes buffered (review M-1).
 */
export const bytesOf = async (
  request: IncomingMessage,
  maxBytes: number = UPLOAD_MAX_BYTES,
  timeoutMs: number = UPLOAD_READ_MS,
): Promise<Uint8Array> => {
  if (reading >= UPLOADS_AT_ONCE) {
    throw new HttpException('Too many uploads at once. Try again.', HttpStatus.TOO_MANY_REQUESTS);
  }
  reading += 1;
  try {
    const body = await collect(request, maxBytes, timeoutMs);

    if (body.byteLength === 0) {
      throw new BadRequestException('body: send the file itself, as a PDF, JPEG or PNG');
    }
    return body;
  } finally {
    reading -= 1;
  }
};

export const fileOf = (download: LeaveAttachmentDownload): StreamableFile =>
  new StreamableFile(Buffer.from(download.content), {
    type: download.mediaType,
    length: download.content.byteLength,
    disposition: `attachment; filename="document"; filename*=UTF-8''${encodeURIComponent(
      download.fileName,
    )}`,
  });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

/** One file of several, named by its id: anything else is refused before it reaches a query. */
export const fileId = (value: string): string => {
  if (!UUID.test(value)) throw new BadRequestException('file must be a UUID');
  return value.toLowerCase();
};

/** A claim's file through one of its doors: the latest one, or the one `file` names. */
export const openClaimFile = async <TQuery extends Query>(
  dispatcher: LeaveDispatcher,
  queryName: TQuery['queryName'],
  claimId: string,
  file: string | undefined,
): Promise<StreamableFile> =>
  fileOf(
    unwrapOrThrow(
      await dispatcher.ask<LeaveAttachmentDownload, TQuery>({
        queryName,
        claimId,
        ...(file === undefined ? {} : { attachmentId: fileId(file) }),
      } as unknown as TQuery),
    ),
  );
