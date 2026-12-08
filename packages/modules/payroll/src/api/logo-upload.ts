import type { IncomingMessage } from 'node:http';

import {
  BadRequestException,
  HttpException,
  HttpStatus,
  PayloadTooLargeException,
  StreamableFile,
} from '@nestjs/common';

import type { CompanyLogoFile } from '../application/company-logo-port.js';
import { LOGO_MAX_BYTES } from '../domain/company-logo.js';

/** A stored logo sent back as the image itself. */
export const asImage = (logo: CompanyLogoFile): StreamableFile =>
  new StreamableFile(Buffer.from(logo.content), {
    type: logo.mediaType,
    length: logo.content.byteLength,
    disposition: 'inline; filename="logo"',
  });

/**
 * Reading a company logo from a request body, as People reads a profile picture: only here, after
 * authentication and the guards ran; never more than 512 KB; never slower than 30 seconds; never
 * more than two at once.
 */

const AT_ONCE = 2;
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
      if (received > LOGO_MAX_BYTES) {
        fail(new PayloadTooLargeException('The logo is larger than 512 KB.'));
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

export const logoBytesOf = async (request: IncomingMessage): Promise<Uint8Array> => {
  if (reading >= AT_ONCE) {
    throw new HttpException('Too many uploads at once. Try again.', HttpStatus.TOO_MANY_REQUESTS);
  }
  reading += 1;
  try {
    const body = await collect(request);
    if (body.byteLength === 0) {
      throw new BadRequestException('body: send the logo itself, as a PNG or JPEG');
    }
    return body;
  } finally {
    reading -= 1;
  }
};
