import 'reflect-metadata';

import { get, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { gunzipSync } from 'node:zlib';

import { Controller, Get, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { loadEnvironment } from '@work/config';
import { afterEach, describe, expect, it } from 'vitest';

import { configureApplication } from '../application.setup.js';

const LONG = Array.from({ length: 200 }, (_, index) => ({ id: index, name: `Person ${index}` }));

@Controller({ path: 'zip', version: '1' })
class ZipController {
  @Get('long')
  public long(): unknown {
    return { items: LONG };
  }

  @Get('short')
  public short(): unknown {
    return { ok: true };
  }
}

let application: INestApplication | undefined;

const start = async (): Promise<Server> => {
  const module = await Test.createTestingModule({ controllers: [ZipController] }).compile();
  application = module.createNestApplication({ logger: false });
  configureApplication(
    application,
    loadEnvironment({
      APP_NAME: 'munaxa-work-test',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/work',
      RATE_LIMIT_ENABLED: 'false',
    }),
  );
  await application.init();
  const server = application.getHttpServer() as Server;
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return server;
};

afterEach(async () => {
  await application?.close();
  application = undefined;
});

/** A plain `http.get`, so nothing between the test and the socket undoes the encoding. */
const raw = (
  server: Server,
  path: string,
  encoding = 'identity',
): Promise<{ status: number; headers: IncomingHttpHeaders; body: Buffer }> => {
  const { port } = server.address() as AddressInfo;
  return new Promise((resolve, reject) => {
    get({ host: '127.0.0.1', port, path, headers: { 'accept-encoding': encoding } }, (response) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk: Buffer) => chunks.push(chunk));
      response.on('end', () =>
        resolve({
          status: response.statusCode ?? 0,
          headers: response.headers,
          body: Buffer.concat(chunks),
        }),
      );
    }).on('error', reject);
  });
};

describe('API compression (P-5)', () => {
  it('gzips a long JSON answer for a client that asks', async () => {
    const server = await start();
    const answer = await raw(server, '/api/v1/zip/long', 'gzip, br');

    expect(answer.status).toBe(200);
    expect(answer.headers['content-encoding']).toBe('gzip');
    expect(answer.headers.vary).toContain('Accept-Encoding');
    const body = answer.body;
    expect(JSON.parse(gunzipSync(body).toString())).toEqual({ items: LONG });
    expect(body.length).toBeLessThan(JSON.stringify({ items: LONG }).length / 3);
  });

  it('sends plain JSON to a client that does not ask', async () => {
    const server = await start();
    const answer = await raw(server, '/api/v1/zip/long');

    expect(answer.headers['content-encoding']).toBeUndefined();
    expect(answer.headers.vary).toContain('Accept-Encoding');
    expect(JSON.parse(answer.body.toString())).toEqual({ items: LONG });
  });

  it('honours gzip;q=0 as a refusal', async () => {
    const server = await start();
    const answer = await raw(server, '/api/v1/zip/long', 'gzip;q=0, identity');

    expect(answer.headers['content-encoding']).toBeUndefined();
  });

  it('leaves a short answer alone', async () => {
    const server = await start();
    const answer = await raw(server, '/api/v1/zip/short', 'gzip');

    expect(answer.headers['content-encoding']).toBeUndefined();
    expect(JSON.parse(answer.body.toString())).toEqual({ ok: true });
  });
});
