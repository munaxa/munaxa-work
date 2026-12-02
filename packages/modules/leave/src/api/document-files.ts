import type { IncomingMessage } from 'node:http';

import {
  BadRequestException,
  HttpException,
  HttpStatus,
  PayloadTooLargeException,
  StreamableFile,
} from '@nestjs/common';

import type { LeaveAttachmentDownload } from '../application/attachment.use-case.js';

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

const collect = (request: IncomingMessage, maxBytes: number): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let received = 0;

    request.on('data', (chunk: Buffer) => {
      received += chunk.byteLength;
      if (received > maxBytes) {
        request.destroy();
        reject(new PayloadTooLargeException('The file is larger than 5 MB.'));
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => {
      resolve(Buffer.concat(chunks));
    });
    request.on('error', reject);
  });

/**
 * The file in the body of an upload, read only here: after authentication, the rate limits and
 * the guards have run, so a caller without a valid session never gets bytes buffered (review M-1).
 */
export const bytesOf = async (
  request: IncomingMessage,
  maxBytes: number = UPLOAD_MAX_BYTES,
): Promise<Uint8Array> => {
  if (reading >= UPLOADS_AT_ONCE) {
    throw new HttpException('Too many uploads at once. Try again.', HttpStatus.TOO_MANY_REQUESTS);
  }
  reading += 1;
  try {
    const body = await collect(request, maxBytes);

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
