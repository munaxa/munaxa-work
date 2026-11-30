import 'reflect-metadata';

import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { PayrollPermissions } from '@work/payroll';
import { uuidV7 } from '@work/kernel';

import { applicationWith, bodyOf, permitting } from './payroll-api-harness.js';

/**
 * The employee portal's payslip routes on the wire. Whose payslips they are is decided on the
 * server (the module's suite proves that); here, that the routes exist under `/me/payroll`, need
 * `payroll.read-own` and nothing wider, and answer a stranger's identifier with 404, never 403.
 */

let open: INestApplication | undefined;

afterEach(async () => {
  await open?.close();
  open = undefined;
});

const serverWith = async (...granted: readonly string[]): Promise<Server> => {
  open = await applicationWith(permitting(...granted));
  return open.getHttpServer() as Server;
};

describe('my payslips over HTTP', () => {
  it('answers a read-own caller with their own list, empty when nobody is resolved', async () => {
    const http = await serverWith(PayrollPermissions.readOwn);
    const body = bodyOf<{ items: readonly unknown[] }>(
      await request(http).get('/api/v1/me/payroll/payslips').expect(200),
    );

    expect(body.items).toEqual([]);
  });

  it('answers 404 for a payslip that is not the caller’s own', async () => {
    const http = await serverWith(PayrollPermissions.readOwn);

    await request(http).get(`/api/v1/me/payroll/payslips/${uuidV7()}`).expect(404);
  });

  it('refuses a caller holding only the register’s payroll.read-result', async () => {
    const http = await serverWith(PayrollPermissions.readResult);

    await request(http).get('/api/v1/me/payroll/payslips').expect(403);
  });

  it('refuses an identifier that is not a UUID before asking anything', async () => {
    const http = await serverWith(PayrollPermissions.readOwn);

    await request(http).get('/api/v1/me/payroll/payslips/not-an-id').expect(400);
  });
});
