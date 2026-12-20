import type { Environment } from '@work/config';
import type { Pool } from 'pg';
import { describe, expect, it } from 'vitest';

import type { S3Client } from '@aws-sdk/client-s3';

import {
  CloudDeletionWorker,
  s3Eraser,
  DELETION_ATTEMPTS,
  isDeletionRequest,
  type DeletionRequest,
} from './cloud-deletion.worker.js';

/** Carrying out Control's deletion of a cancelled customer's Work data (20 Dec 2026). */

const CONTROL = 'https://control.munaxa.test';
const ISSUER = 'https://id.munaxa.test';
const ORGANISATION = '0192cccc-0000-7000-8000-000000000003';
const TENANT = '0192bbbb-0000-7000-8000-000000000002';
const REQUEST: DeletionRequest = {
  id: '0192aaaa-0000-7000-8000-000000000001',
  tenantId: TENANT,
  approval: 'head.body.signature',
};
const GONE = { outcome: 'done', organisation: 'gone' };

const environment = (overrides: Partial<Environment> = {}): Environment =>
  ({
    WORK_CLOUD_DELETION: 'enabled',
    LICENSING_MODE: 'CONTROL_PLANE',
    CONTROL_PLANE_URL: CONTROL,
    CONTROL_PLANE_TOKEN: 'mxc_control_token_for_tests',
    DOCUMENTS_STORAGE: 'none',
    PLATFORM_AUTH_ISSUER: ISSUER,
    WORK_CLOUD_SETUP_CLIENT_ID: 'work-cloud',
    WORK_CLOUD_SETUP_CLIENT_SECRET: 'work-cloud-secret',
    ...overrides,
  }) as Environment;

/** A database answering the two functions in turn, and recording what it was asked. */
const fakeDatabase = (
  purge: { outcome: string; rows_purged: string } | Error,
  purgedAt: Date | null = null,
  binding: {
    platform_issuer: string;
    platform_tenant_id: string;
    created_by: string;
  } | null = null,
) => {
  const queries: { text: string; values: unknown[] }[] = [];
  const reads: unknown[][] = [];
  const pool = {
    connect: () =>
      Promise.resolve({
        query: (text: string, values: unknown[] = []) => {
          if (!text.includes('tenant_platform_binding')) {
            if (text.includes('set_config')) reads.push(values);
            return Promise.resolve({ rows: [] });
          }
          return Promise.resolve({ rows: binding === null ? [] : [binding] });
        },
        release: () => undefined,
      }),
    query: (text: string, values: unknown[]) => {
      queries.push({ text, values });
      if (text.includes('app_close_tenant')) {
        return Promise.resolve({ rows: [{ closed_at: new Date(), purged_at: purgedAt }] });
      }
      return purge instanceof Error ? Promise.reject(purge) : Promise.resolve({ rows: [purge] });
    },
  } as unknown as Pool;
  return { pool, queries, reads };
};

const fakeEraser = () => {
  const prefixes: string[] = [];
  const erase = (prefix: string): Promise<number> => {
    prefixes.push(prefix);
    return Promise.resolve(2);
  };
  return { prefixes, erase };
};

const fakeControl = (
  items: unknown[],
  identity: { status: number; body: unknown } | Error = { status: 200, body: {} },
) => {
  const reports: { url: string; body: unknown }[] = [];
  const closes: { url: string; body: unknown; authorization: unknown }[] = [];
  const impl = ((url: string, init: RequestInit = {}) => {
    if (url.startsWith(ISSUER)) {
      closes.push({
        url,
        body: JSON.parse(init.body as string) as unknown,
        authorization: (init.headers as Record<string, string>).authorization,
      });
      if (identity instanceof Error) return Promise.reject(identity);
      return Promise.resolve({
        ok: identity.status === 200,
        status: identity.status,
        json: () => Promise.resolve(identity.body),
      });
    }
    if ((init.method ?? 'GET') === 'GET') {
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ items }) });
    }
    reports.push({ url, body: JSON.parse(init.body as string) as unknown });
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
  }) as unknown as typeof fetch;
  return { impl, reports, closes };
};

describe('deleting a cancelled customer from Work', () => {
  it('closes, erases the documents, purges, erases again and reports done', async () => {
    const db = fakeDatabase({ outcome: 'purged', rows_purged: '42' });
    const files = fakeEraser();
    const control = fakeControl([REQUEST, { id: 'x', tenantId: 'not-a-uuid' }]);
    const worker = new CloudDeletionWorker(environment(), db.pool, control.impl, files.erase);

    expect(await worker.tick()).toBe(1);

    expect(db.queries.map((query) => query.values)).toEqual([
      [TENANT, `cloud-deletion:${REQUEST.id}`],
      [TENANT],
    ]);
    expect(files.prefixes).toEqual([`tenants/${TENANT}/`, `tenants/${TENANT}/`]);
    expect(control.reports).toEqual([
      { url: `${CONTROL}/api/v1/products/work/deletions/${REQUEST.id}`, body: GONE },
    ]);
  });

  it('waits, without a report, until an hour after the closure', async () => {
    const db = fakeDatabase({ outcome: 'too-soon', rows_purged: '0' });
    const control = fakeControl([REQUEST]);
    const worker = new CloudDeletionWorker(
      environment(),
      db.pool,
      control.impl,
      fakeEraser().erase,
    );
    expect(await worker.tick()).toBe(0);
    expect(control.reports).toEqual([]);
  });

  it('reports done again for a company already purged, erasing what is left', async () => {
    const db = fakeDatabase({ outcome: 'purged', rows_purged: '0' }, new Date());
    const files = fakeEraser();
    const worker = new CloudDeletionWorker(environment(), db.pool, undefined, files.erase);
    expect(await worker.carryOut(REQUEST)).toEqual(GONE);
    expect(db.queries).toHaveLength(1);
    expect(files.prefixes).toEqual([`tenants/${TENANT}/`]);
  });

  it('reports a purge a trigger or a reference blocks, once', async () => {
    const db = fakeDatabase(Object.assign(new Error('purge_blocked'), { code: 'P0001' }));
    const worker = new CloudDeletionWorker(environment(), db.pool, undefined, fakeEraser().erase);
    expect(await worker.carryOut(REQUEST)).toEqual({ outcome: 'failed', reason: 'PURGE_BLOCKED' });
    expect(await worker.carryOut(REQUEST)).toBe('later');
  });

  it("reports the database's refusal of a company cloud setup did not make, once", async () => {
    const db = fakeDatabase(Object.assign(new Error('not_a_cloud_tenant'), { code: 'P0001' }));
    const worker = new CloudDeletionWorker(environment(), db.pool, undefined, fakeEraser().erase);
    expect(await worker.carryOut(REQUEST)).toEqual({
      outcome: 'failed',
      reason: 'NOT_A_CLOUD_TENANT',
    });
  });

  it('tries a passing failure again, and reports it once after many passes', async () => {
    const db = fakeDatabase(new Error('connection reset'));
    const worker = new CloudDeletionWorker(environment(), db.pool, undefined, fakeEraser().erase);
    const outcomes = [];
    for (let pass = 0; pass < DELETION_ATTEMPTS + 2; pass += 1) {
      outcomes.push(await worker.carryOut(REQUEST));
    }
    expect(outcomes.filter((outcome) => outcome !== 'later')).toEqual([
      { outcome: 'failed', reason: 'DELETION_UNAVAILABLE' },
    ]);
  });

  it('does nothing outside the deletion task (the API never deletes)', async () => {
    const db = fakeDatabase({ outcome: 'purged', rows_purged: '1' });
    const control = fakeControl([REQUEST]);
    const worker = new CloudDeletionWorker(
      environment({ WORK_CLOUD_DELETION: 'disabled' }),
      db.pool,
      control.impl,
    );
    expect(await worker.tick()).toBe(0);
    expect(db.queries).toEqual([]);
  });

  describe("the company's sign-in organisation", () => {
    const bound = {
      platform_issuer: ISSUER,
      platform_tenant_id: ORGANISATION,
      created_by: 'cloud-setup:0192dddd',
    };

    it('asks Identity to remove it, by id and with the client that made it, before closing', async () => {
      const db = fakeDatabase({ outcome: 'purged', rows_purged: '3' }, null, bound);
      const control = fakeControl([], { status: 200, body: { result: 'erased' } });
      const worker = new CloudDeletionWorker(
        environment(),
        db.pool,
        control.impl,
        fakeEraser().erase,
      );

      expect(await worker.carryOut(REQUEST)).toEqual({ outcome: 'done', organisation: 'erased' });
      expect(db.reads).toEqual([[TENANT]]);
      expect(control.closes).toEqual([
        {
          url: `${ISSUER}/api/auth/oidc/organisations/close`,
          body: { organisationId: ORGANISATION, deletion: REQUEST.id, approval: REQUEST.approval },
          authorization: `Basic ${Buffer.from('work-cloud:work-cloud-secret').toString('base64')}`,
        },
      ]);
      expect(db.queries).toHaveLength(2);
    });

    it('closes nothing while Identity cannot answer, and reports it once after many passes', async () => {
      const db = fakeDatabase({ outcome: 'purged', rows_purged: '3' }, null, bound);
      const control = fakeControl([], new Error('connect ECONNREFUSED'));
      const worker = new CloudDeletionWorker(
        environment(),
        db.pool,
        control.impl,
        fakeEraser().erase,
      );
      const outcomes = [];
      for (let pass = 0; pass < DELETION_ATTEMPTS + 1; pass += 1) {
        outcomes.push(await worker.carryOut(REQUEST));
      }
      expect(outcomes.filter((outcome) => outcome !== 'later')).toEqual([
        { outcome: 'failed', reason: 'IDENTITY_UNAVAILABLE' },
      ]);
      expect(db.queries).toEqual([]);
    });

    it("still deletes the company's data when the organisation is not Work's to remove", async () => {
      const db = fakeDatabase({ outcome: 'purged', rows_purged: '3' }, null, bound);
      const control = fakeControl([], {
        status: 403,
        body: { error: 'organisation_not_served' },
      });
      const worker = new CloudDeletionWorker(
        environment(),
        db.pool,
        control.impl,
        fakeEraser().erase,
      );
      expect(await worker.carryOut(REQUEST)).toEqual({ outcome: 'done', organisation: 'not-ours' });
    });

    it('never deletes a company an operator bound by hand (review L-2)', async () => {
      const db = fakeDatabase({ outcome: 'purged', rows_purged: '3' }, null, {
        ...bound,
        created_by: 'bootstrap-tenant',
      });
      const control = fakeControl([]);
      const worker = new CloudDeletionWorker(
        environment(),
        db.pool,
        control.impl,
        fakeEraser().erase,
      );
      expect(await worker.carryOut(REQUEST)).toEqual({
        outcome: 'failed',
        reason: 'NOT_A_CLOUD_TENANT',
      });
      expect(control.closes).toEqual([]);
      expect(db.queries).toEqual([]);
    });

    it("asks nothing of Identity without Control's signed deletion, and says so", async () => {
      const db = fakeDatabase({ outcome: 'purged', rows_purged: '3' }, null, bound);
      const control = fakeControl([]);
      const worker = new CloudDeletionWorker(
        environment(),
        db.pool,
        control.impl,
        fakeEraser().erase,
      );
      expect(await worker.carryOut({ id: REQUEST.id, tenantId: TENANT })).toEqual({
        outcome: 'done',
        organisation: 'none',
      });
      expect(control.closes).toEqual([]);
    });

    it('tries a refused approval again, with the next one Control signs', async () => {
      const db = fakeDatabase({ outcome: 'purged', rows_purged: '3' }, null, bound);
      const control = fakeControl([], { status: 403, body: { error: 'approval_refused' } });
      const worker = new CloudDeletionWorker(
        environment(),
        db.pool,
        control.impl,
        fakeEraser().erase,
      );
      expect(await worker.carryOut(REQUEST)).toBe('later');
      expect(db.queries).toEqual([]);
    });

    it('reports a refusal once and deletes nothing', async () => {
      const db = fakeDatabase({ outcome: 'purged', rows_purged: '3' }, null, bound);
      const control = fakeControl([], {
        status: 403,
        body: { error: 'organisations_not_allowed' },
      });
      const worker = new CloudDeletionWorker(
        environment(),
        db.pool,
        control.impl,
        fakeEraser().erase,
      );
      expect(await worker.carryOut(REQUEST)).toEqual({
        outcome: 'failed',
        reason: 'IDENTITY_REFUSED',
      });
      expect(await worker.carryOut(REQUEST)).toBe('later');
      expect(db.queries).toEqual([]);
    });

    it('never calls Identity for a company bound to another issuer', async () => {
      const db = fakeDatabase({ outcome: 'purged', rows_purged: '3' }, null, {
        ...bound,
        platform_issuer: 'https://elsewhere.test',
      });
      const control = fakeControl([]);
      const worker = new CloudDeletionWorker(
        environment(),
        db.pool,
        control.impl,
        fakeEraser().erase,
      );
      expect(await worker.carryOut(REQUEST)).toEqual({ outcome: 'done', organisation: 'not-ours' });
      expect(control.closes).toEqual([]);
    });
  });

  it('takes only ids and tenant ids that are UUIDs', () => {
    expect(isDeletionRequest(REQUEST)).toBe(true);
    expect(isDeletionRequest({ id: REQUEST.id, tenantId: 'acme' })).toBe(false);
    expect(isDeletionRequest({ ...REQUEST, approval: 42 })).toBe(false);
    expect(isDeletionRequest(null)).toBe(false);
  });
});

describe("erasing a company's documents", () => {
  it('erases every version and delete marker under the prefix, page by page, and nothing else', async () => {
    const prefix = `tenants/${TENANT}/`;
    const pages = [
      {
        IsTruncated: true,
        NextKeyMarker: `${prefix}b`,
        NextVersionIdMarker: 'v2',
        Versions: [{ Key: `${prefix}a`, VersionId: 'v1' }],
        DeleteMarkers: [{ Key: `${prefix}a`, VersionId: 'm1' }],
      },
      {
        IsTruncated: false,
        Versions: [
          { Key: `${prefix}b`, VersionId: 'v2' },
          { Key: 'tenants/other/x', VersionId: 'v9' },
        ],
      },
    ];
    const sent: { name: string; input: Record<string, unknown> }[] = [];
    const client = {
      send: (command: { constructor: { name: string }; input: Record<string, unknown> }) => {
        sent.push({ name: command.constructor.name, input: command.input });
        return Promise.resolve(
          command.constructor.name === 'ListObjectVersionsCommand' ? pages.shift() : { Errors: [] },
        );
      },
    } as unknown as S3Client;

    expect(await s3Eraser(client, 'work-files')(prefix)).toBe(3);
    const deletes = sent.filter((call) => call.name === 'DeleteObjectsCommand');
    expect(deletes.map((call) => (call.input.Delete as { Objects: unknown[] }).Objects)).toEqual([
      [
        { Key: `${prefix}a`, VersionId: 'v1' },
        { Key: `${prefix}a`, VersionId: 'm1' },
      ],
      [{ Key: `${prefix}b`, VersionId: 'v2' }],
    ]);
    expect(sent[2]?.input).toMatchObject({ KeyMarker: `${prefix}b`, VersionIdMarker: 'v2' });
  });

  it("refuses anything but one tenant's prefix", async () => {
    const client = { send: () => Promise.reject(new Error('never')) } as unknown as S3Client;
    for (const prefix of ['', 'tenants/', `tenants/${TENANT}`, 'documents/']) {
      await expect(s3Eraser(client, 'work-files')(prefix)).rejects.toThrow('Not a tenant prefix');
    }
  });
});
