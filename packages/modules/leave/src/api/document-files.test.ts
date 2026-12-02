import type { IncomingMessage } from 'node:http';
import { PassThrough } from 'node:stream';

import { describe, expect, it } from 'vitest';

import { UPLOADS_AT_ONCE, bytesOf } from './document-files.js';

/** Reading an upload's body after the guards ran (ADR-0086, review M-1). */

const sending = (...chunks: Buffer[]): IncomingMessage => {
  const stream = new PassThrough();

  queueMicrotask(() => {
    for (const chunk of chunks) stream.write(chunk);
    stream.end();
  });
  return stream as unknown as IncomingMessage;
};

describe('the body of an upload', () => {
  it('is the bytes sent', async () => {
    const bytes = await bytesOf(sending(Buffer.from('%PDF-'), Buffer.from('1.7')), 10);

    expect(Buffer.from(bytes).toString()).toBe('%PDF-1.7');
  });

  it('is refused when larger than the limit, or empty', async () => {
    await expect(bytesOf(sending(Buffer.alloc(6), Buffer.alloc(6)), 10)).rejects.toThrow(/5 MB/);
    await expect(bytesOf(sending(), 10)).rejects.toThrow(/send the file/);
  });

  it('is read for only a few uploads at once', async () => {
    const waiting = Array.from({ length: UPLOADS_AT_ONCE }, () => new PassThrough());
    const reads = waiting.map((stream) => bytesOf(stream as unknown as IncomingMessage, 10));

    await expect(bytesOf(sending(Buffer.from('x')), 10)).rejects.toThrow(/Too many uploads/);
    for (const stream of waiting) stream.end(Buffer.from('x'));
    await Promise.all(reads);
    await expect(bytesOf(sending(Buffer.from('x')), 10)).resolves.toHaveLength(1);
  });
});
