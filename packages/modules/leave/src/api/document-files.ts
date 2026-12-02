import { BadRequestException, StreamableFile } from '@nestjs/common';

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

export const bytesOf = (body: unknown): Uint8Array => {
  if (!Buffer.isBuffer(body) || body.byteLength === 0) {
    throw new BadRequestException('body: send the file itself, as a PDF, JPEG or PNG');
  }
  return body;
};

export const fileOf = (download: LeaveAttachmentDownload): StreamableFile =>
  new StreamableFile(Buffer.from(download.content), {
    type: download.mediaType,
    length: download.content.byteLength,
    disposition: `attachment; filename="document"; filename*=UTF-8''${encodeURIComponent(
      download.fileName,
    )}`,
  });
