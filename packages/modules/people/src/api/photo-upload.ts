import type { IncomingMessage } from 'node:http';

import {
  BadRequestException,
  HttpException,
  HttpStatus,
  PayloadTooLargeException,
} from '@nestjs/common';

import { PHOTO_MAX_BYTES } from '../domain/person-photo.js';

/**
 * Reading a profile picture from a request body, as Leave reads a document (ADR-0086, review M-1):
 * only here, after authentication and the guards ran; never more than 1 MB; never slower than
 * 30 seconds; never more than a few at once.
 */

const AT_ONCE = 4;
const READ_MS = 30_000;
let reading = 0;

const collect = (request: IncomingMessage): Promise<Buffer> =>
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
    }, READ_MS);

    request.on('data', (chunk: Buffer) => {
      received += chunk.byteLength;
      if (received > PHOTO_MAX_BYTES) {
        fail(new PayloadTooLargeException('The photo is larger than 1 MB.'));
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
    request.on('close', () => {
      fail(new BadRequestException('The upload was interrupted.'));
    });
  });

export const photoBytesOf = async (request: IncomingMessage): Promise<Uint8Array> => {
  if (reading >= AT_ONCE) {
    throw new HttpException('Too many uploads at once. Try again.', HttpStatus.TOO_MANY_REQUESTS);
  }
  reading += 1;
  try {
    const body = await collect(request);
    if (body.byteLength === 0) {
      throw new BadRequestException('body: send the photo itself, as a JPEG or PNG');
    }
    return body;
  } finally {
    reading -= 1;
  }
};
