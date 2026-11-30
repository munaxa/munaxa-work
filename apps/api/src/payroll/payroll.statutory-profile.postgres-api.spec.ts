import 'reflect-metadata';

import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  CONNECTION,
  TENANT_A,
  TENANT_B,
  httpOf,
  openPostgresApi,
  requireDatabaseInCi,
  type PostgresApiFixture,
} from './payroll-postgres.fixture.js';

/**
 * An employee's statutory profile over real PostgreSQL: append-only versions, the Jordan parser at
 * the edge, row-level security between tenants, and a table that refuses every update.
 */

requireDatabaseInCi('Payroll statutory profile over PostgreSQL');

const everything = { holds: (): Promise<boolean> => Promise.resolve(true) };

const PROFILE = {
  residency: 'resident',
  nationality: 'jordanian',
  familyStatusCertificateFiled: true,
  claimsDependantsExemption: true,
  ssc: { category: 'private_sector', reportedContributionWageMinor: '1200000' },
};

const pathOf = (employmentId: string): string =>
  `/api/v1/payroll/employments/${employmentId}/statutory-profiles/JO`;

describe.skipIf(CONNECTION === undefined)('payroll statutory profile over PostgreSQL', () => {
  let fixture: PostgresApiFixture;
  let admin: Pool;
  const opened: INestApplication[] = [];

  beforeAll(async () => {
    fixture = await openPostgresApi();
    admin = new Pool({ connectionString: CONNECTION, max: 1 });
  });

  afterAll(async () => {
    await admin.end();
    await fixture.close();
  });

  beforeEach(async () => {
    await fixture.truncate();
  });

  afterEach(async () => {
    for (const application of opened.splice(0)) await application.close();
  });

  const appFor = async (tenantId: string): Promise<Server> => {
    const application = await fixture.applicationFor(tenantId, everything);

    opened.push(application);
    return httpOf(application);
  };

  it('records versions, reads the latest and refuses a stale one', async () => {
    const http = await appFor(TENANT_A);
    const employmentId = await fixture.seedEmployment(TENANT_A);

    await request(http).get(pathOf(employmentId)).expect(404);

    const first = await request(http)
      .put(pathOf(employmentId))
      .send({ profile: PROFILE })
      .expect(200);
    expect(first.body).toEqual({ profileVersion: 1 });

    await request(http)
      .put(pathOf(employmentId))
      .send({ profile: { ...PROFILE, claimsDependantsExemption: false }, expectedVersion: 1 })
      .expect(200);
    // Somebody who read version 1 and saves after the change above is refused, not merged.
    await request(http)
      .put(pathOf(employmentId))
      .send({ profile: PROFILE, expectedVersion: 1 })
      .expect(409);

    const current = await request(http).get(pathOf(employmentId)).expect(200);

    expect(current.body).toMatchObject({
      employmentId,
      countryCode: 'JO',
      profileVersion: 2,
      profile: { claimsDependantsExemption: false },
    });
  });

  it('answers 400 naming the fields the Jordan parser refuses', async () => {
    const http = await appFor(TENANT_A);
    const employmentId = await fixture.seedEmployment(TENANT_A);

    const refused = await request(http)
      .put(pathOf(employmentId))
      .send({ profile: { ...PROFILE, ssc: { category: 'astronaut' } } })
      .expect(400);

    expect(JSON.stringify(refused.body)).toContain('profile.ssc.category');
  });

  it('is invisible to another tenant', async () => {
    const employmentId = await fixture.seedEmployment(TENANT_A);

    await request(await appFor(TENANT_A))
      .put(pathOf(employmentId))
      .send({ profile: PROFILE })
      .expect(200);
    await request(await appFor(TENANT_B))
      .get(pathOf(employmentId))
      .expect(404);
  });

  it('refuses to edit or delete a recorded version, even as the table owner', async () => {
    const employmentId = await fixture.seedEmployment(TENANT_A);

    await request(await appFor(TENANT_A))
      .put(pathOf(employmentId))
      .send({ profile: PROFILE })
      .expect(200);

    await expect(
      admin.query(`update payroll_statutory_profile set profile = '{}' where employment_id = $1`, [
        employmentId,
      ]),
    ).rejects.toThrow(/payroll_statutory_profile_immutable/);
    await expect(
      admin.query(`delete from payroll_statutory_profile where employment_id = $1`, [employmentId]),
    ).rejects.toThrow(/payroll_statutory_profile_immutable/);
  });
});
