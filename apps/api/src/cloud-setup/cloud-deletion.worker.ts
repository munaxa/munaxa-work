import {
  DeleteObjectsCommand,
  ListObjectVersionsCommand,
  type ObjectIdentifier,
  S3Client,
} from '@aws-sdk/client-s3';
import {
  Inject,
  Injectable,
  Logger,
  Optional,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type { Environment } from '@work/config';
import type { Pool } from 'pg';

import { ENVIRONMENT } from '../configuration/environment.provider.js';
import { tenantPrefix } from '../integrations/s3-document-storage.js';
import { DATABASE_POOL } from '../persistence/database.module.js';
import { CLOUD_SETUP_FETCH } from './cloud-setup.worker.js';

/**
 * Deletes a cancelled cloud customer's Work data once Munaxa Control says its time is up
 * (20 Dec 2026).
 *
 * Munaxa's terms keep a cancelled customer's data export-only for 90 days; Control emails them 30
 * and 7 days before, and once the date passes lists the deletion for this deployment. Every 30
 * seconds this asks Control, with the deployment's existing credential, and for each tenant:
 *
 *   0. asks Identity to remove the company's sign-in organisation, through the same client that made
 *      it (`POST /api/auth/oidc/organisations/close`): Identity erases it when Work made it, or only
 *      lets go of it when the customer's organisation is shared with other products;
 *   1. closes it (`app_close_tenant`): its organisation binding goes, so nobody signs in to it;
 *   2. erases its documents, every stored version of every object under `tenants/<id>/`;
 *   3. an hour after the closure, purges it (`app_purge_tenant`): every row in every table,
 *      finished payroll and audit records included, then its memberships and the workforce users
 *      who belong to no other company;
 *   4. erases its documents once more (anything uploaded while it was closing) and tells Control.
 *
 * Every step is safe to repeat. A passing failure is tried again on every pass and reported to
 * Control once it keeps failing; a refusal is reported once.
 *
 * Only in the deletion task (`dist/cloud-deletion.js`, WORK_CLOUD_DELETION=enabled), one copy, as
 * the owner role: the API runs none of this and may not call the two functions (security review
 * 20 Dec, M-2, L-1, I-2). Only a company Control's New customer made is deleted (its binding written
 * by cloud setup, L-2); Identity removes the organisation only with Control's signed deletion
 * (M-1), and Control is told what Identity did (L-4).
 */

/** Injected in tests: erases every stored object (every version) under a prefix. */
export const CLOUD_DELETION_ERASER = Symbol('CLOUD_DELETION_ERASER');
export type PrefixEraser = (prefix: string) => Promise<number>;

export interface DeletionRequest {
  readonly id: string;
  readonly tenantId: string;
  /** Control's signed deletion, for Identity; absent for a customer Control did not set up. */
  readonly approval?: string | undefined;
}
/** What Identity did with the company's sign-in organisation, as Control records it. */
export type OrganisationResult = 'erased' | 'closed' | 'left' | 'gone' | 'none' | 'not-ours';
export type DeletionReport =
  | { readonly outcome: 'done'; readonly organisation?: OrganisationResult }
  | { readonly outcome: 'failed'; readonly reason: string };

/** A passing failure is reported to Control after this many passes, once. */
export const DELETION_ATTEMPTS = 10;

const TICK_MS = 30_000;
const TIMEOUT_MS = 8_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isDeletionRequest = (value: unknown): value is DeletionRequest => {
  const v = value as Partial<DeletionRequest> | null;
  return (
    typeof v?.id === 'string' &&
    UUID.test(v.id) &&
    typeof v.tenantId === 'string' &&
    UUID.test(v.tenantId) &&
    (v.approval === undefined || (typeof v.approval === 'string' && v.approval.length <= 4_096))
  );
};

const identityResult = (value: unknown): OrganisationResult =>
  value === 'erased' || value === 'closed' || value === 'left' || value === 'gone' ? value : 'gone';

interface Binding {
  readonly platform_issuer: string;
  readonly platform_tenant_id: string;
  readonly created_by: string;
}

/** The versions and delete markers of one listing page that are under the prefix. */
const identifiersOf = (
  page: {
    Versions?: { Key?: string; VersionId?: string }[];
    DeleteMarkers?: { Key?: string; VersionId?: string }[];
  },
  prefix: string,
): ObjectIdentifier[] =>
  [...(page.Versions ?? []), ...(page.DeleteMarkers ?? [])].flatMap((entry) =>
    entry.Key?.startsWith(prefix) === true ? [{ Key: entry.Key, VersionId: entry.VersionId }] : [],
  );

/** Erases a list of object versions, a thousand at a time; refuses a partial answer. */
const eraseAll = async (
  client: S3Client,
  bucket: string,
  objects: readonly ObjectIdentifier[],
): Promise<void> => {
  for (let start = 0; start < objects.length; start += 1_000) {
    const batch = objects.slice(start, start + 1_000);
    const answer = await client.send(
      new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: batch, Quiet: true } }),
    );
    if ((answer.Errors?.length ?? 0) > 0) throw new Error('Some objects were not erased');
  }
};

/** Every version and delete marker under a tenant's prefix, page by page. */
export const s3Eraser =
  (client: S3Client, bucket: string): PrefixEraser =>
  async (prefix) => {
    if (!/^tenants\/[0-9a-f-]{36}\/$/i.test(prefix)) throw new Error('Not a tenant prefix');
    let erased = 0;
    let markers: { KeyMarker?: string; VersionIdMarker?: string } = {};
    for (;;) {
      const page = await client.send(
        new ListObjectVersionsCommand({ Bucket: bucket, Prefix: prefix, ...markers }),
      );
      const objects = identifiersOf(page, prefix);
      await eraseAll(client, bucket, objects);
      erased += objects.length;
      if (page.IsTruncated !== true || page.NextKeyMarker === undefined) return erased;
      markers = { KeyMarker: page.NextKeyMarker, VersionIdMarker: page.NextVersionIdMarker };
    }
  };

/** Identity, through the client that made the company's organisation (checked at start). */
const identityOf = (environment: Environment) => {
  const issuer = environment.PLATFORM_AUTH_ISSUER ?? '';
  const id = encodeURIComponent(environment.WORK_CLOUD_SETUP_CLIENT_ID ?? '');
  const secret = encodeURIComponent(environment.WORK_CLOUD_SETUP_CLIENT_SECRET ?? '');
  return {
    url: issuer.replace(/\/+$/, ''),
    issuer,
    authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`,
  };
};

/** The documents bucket's eraser, or none when documents are not kept in S3. */
const eraserOf = (environment: Environment): PrefixEraser | null => {
  const bucket = environment.DOCUMENTS_S3_BUCKET;
  if (environment.DOCUMENTS_STORAGE !== 's3' || bucket === undefined) return null;
  const region = environment.DOCUMENTS_S3_REGION;
  return s3Eraser(new S3Client(region === undefined ? {} : { region }), bucket);
};

type Outcome = DeletionReport | 'later';
type SignIn = Outcome | { readonly organisation: OrganisationResult };

@Injectable()
export class CloudDeletionWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CloudDeletionWorker.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private readonly enabled: boolean;
  private readonly control: { readonly url: string; readonly token: string };
  private readonly identity: {
    readonly url: string;
    readonly issuer: string;
    readonly authorization: string;
  };
  private readonly erase: PrefixEraser | null;
  private readonly fetch: typeof fetch;
  private readonly tries = new Map<string, number>();
  private readonly reported = new Set<string>();
  /** What Identity answered, kept across the hour between closing and purging. */
  private readonly organisations = new Map<string, OrganisationResult>();

  public constructor(
    @Inject(ENVIRONMENT) environment: Environment,
    @Inject(DATABASE_POOL) private readonly pool: Pool,
    @Optional() @Inject(CLOUD_SETUP_FETCH) fetchImpl?: typeof fetch,
    @Optional() @Inject(CLOUD_DELETION_ERASER) eraser?: PrefixEraser,
  ) {
    this.fetch = fetchImpl ?? globalThis.fetch;
    this.enabled =
      environment.WORK_CLOUD_DELETION === 'enabled' &&
      environment.LICENSING_MODE === 'CONTROL_PLANE';
    this.control = {
      url: (environment.CONTROL_PLANE_URL ?? '').replace(/\/+$/, ''),
      token: environment.CONTROL_PLANE_TOKEN ?? '',
    };
    this.identity = identityOf(environment);
    this.erase = eraser ?? eraserOf(environment);
  }

  public onModuleInit(): void {
    if (!this.enabled) return;
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref();
  }

  public onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** One pass. Public so tests can drive it. Never throws. */
  public async tick(): Promise<number> {
    if (!this.enabled || this.running) return 0;
    this.running = true;
    try {
      let reports = 0;
      for (const request of await this.pending()) {
        const outcome = await this.carryOut(request);
        if (outcome === 'later') continue;
        if (await this.send(request.id, outcome)) reports += 1;
      }
      return reports;
    } catch (error) {
      this.logger.warn(`Work data deletion pass failed: ${(error as Error).name}`);
      return 0;
    } finally {
      this.running = false;
    }
  }

  public async carryOut(request: DeletionRequest): Promise<Outcome> {
    try {
      // Before the binding goes: it is the only record of which organisation is the company's.
      const signIn = await this.closeOrganisation(request);
      if (signIn === 'later' || 'outcome' in signIn) return signIn;
      this.organisations.set(request.id, signIn.organisation);
      const purged = await this.purge(request);
      if (purged !== 'purged') return purged;
      // Anything stored while the company was closing goes too.
      await this.eraseDocuments(request.tenantId);
      const organisation = this.organisations.get(request.id) ?? signIn.organisation;
      this.forget(request.id);
      return { outcome: 'done', organisation };
    } catch (error) {
      const message = (error as { message?: string }).message;
      if (message === 'purge_blocked') return this.refuse(request.id, 'PURGE_BLOCKED');
      if (message === 'not_a_cloud_tenant') return this.refuse(request.id, 'NOT_A_CLOUD_TENANT');
      this.logger.warn(`Work data deletion step failed: ${(error as Error).name}`);
      return this.again(request.id, 'DELETION_UNAVAILABLE');
    }
  }

  /** Closes the company, erases its documents and, an hour after the closure, purges its rows. */
  private async purge(request: DeletionRequest): Promise<Outcome | 'purged'> {
    const tenant = request.tenantId;
    const closed = await this.pool.query<{ purged_at: Date | null }>(
      'select closed_at, purged_at from app_close_tenant($1::uuid, $2)',
      [tenant, `cloud-deletion:${request.id}`],
    );
    if (closed.rows[0]?.purged_at != null) return 'purged';
    await this.eraseDocuments(tenant);
    const purged = await this.pool.query<{ outcome: string; rows_purged: string }>(
      'select outcome, rows_purged::text from app_purge_tenant($1::uuid)',
      [tenant],
    );
    const outcome = purged.rows[0]?.outcome;
    if (outcome === 'too-soon') return 'later';
    if (outcome !== 'purged') return this.again(request.id, 'PURGE_UNAVAILABLE');
    this.logger.log(`Work company ${tenant} deleted (${purged.rows[0]?.rows_purged ?? '0'} rows)`);
    return 'purged';
  }

  /**
   * Identity's part: what it did once the organisation is removed or let go of, or `gone` when
   * there is no binding (a repeat: the binding goes only after Identity answered), or `not-ours`
   * when it is bound to another issuer or served by another client: the company's data still goes.
   * A company cloud setup did not make is refused here, before anything changes (review L-2).
   */
  private async closeOrganisation(request: DeletionRequest): Promise<SignIn> {
    const binding = await this.bindingOf(request.tenantId);
    if (binding === undefined) {
      return { organisation: this.organisations.get(request.id) ?? 'gone' };
    }
    if (!binding.created_by.startsWith('cloud-setup:')) {
      return this.refuse(request.id, 'NOT_A_CLOUD_TENANT');
    }
    if (binding.platform_issuer !== this.identity.issuer) return { organisation: 'not-ours' };
    if (request.approval === undefined) {
      this.logger.warn(`Work company ${request.tenantId}: no signed deletion, organisation left`);
      return { organisation: 'none' };
    }
    return this.askIdentity(request, binding, request.approval);
  }

  private async askIdentity(
    request: DeletionRequest,
    binding: Binding,
    approval: string,
  ): Promise<SignIn> {
    let status: number;
    let error: string | undefined;
    let result: unknown;
    try {
      const response = await this.fetch(`${this.identity.url}/api/auth/oidc/organisations/close`, {
        method: 'POST',
        headers: {
          authorization: this.identity.authorization,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          organisationId: binding.platform_tenant_id,
          deletion: request.id,
          approval,
        }),
        // A redirect would carry the client secret somewhere this deployment was not told about.
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      status = response.status;
      const body = (await response.json().catch(() => ({}))) as {
        error?: unknown;
        result?: unknown;
      };
      error = typeof body.error === 'string' ? body.error : undefined;
      result = body.result;
    } catch (failure) {
      this.logger.warn(`Identity unreachable for a Work deletion: ${(failure as Error).name}`);
      return this.again(request.id, 'IDENTITY_UNAVAILABLE');
    }
    if (status === 200) return { organisation: identityResult(result) };
    if (status === 403 && error === 'organisation_not_served') {
      this.logger.warn(
        `Work company ${request.tenantId}: its organisation is not Work's to remove`,
      );
      return { organisation: 'not-ours' };
    }
    // An approval refused (one that ran out between passes) is fetched afresh on the next pass.
    if (status === 403 && error === 'approval_refused') {
      return this.again(request.id, 'IDENTITY_APPROVAL_REFUSED');
    }
    if (status === 400 || status === 403) return this.refuse(request.id, 'IDENTITY_REFUSED');
    return this.again(request.id, 'IDENTITY_UNAVAILABLE');
  }

  /** The company's own binding, read in its own context (row-level security). */
  private async bindingOf(tenant: string): Promise<Binding | undefined> {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      await client.query("select set_config('app.tenant_id', $1, true)", [tenant]);
      const { rows } = await client.query<Binding>(
        `select platform_issuer, platform_tenant_id, created_by
           from tenant_platform_binding where tenant_id = $1::uuid`,
        [tenant],
      );
      await client.query('commit');
      return rows[0];
    } catch (failure) {
      await client.query('rollback').catch(() => undefined);
      throw failure;
    } finally {
      client.release();
    }
  }

  private async eraseDocuments(tenant: string): Promise<void> {
    if (this.erase === null) return;
    const erased = await this.erase(tenantPrefix(tenant));
    if (erased > 0)
      this.logger.log(`Work company ${tenant}: ${String(erased)} stored objects erased`);
  }

  private refuse(id: string, reason: string): Outcome {
    if (this.reported.has(id)) return 'later';
    this.reported.add(id);
    return { outcome: 'failed', reason };
  }

  private again(id: string, reason: string): Outcome {
    const tries = (this.tries.get(id) ?? 0) + 1;
    this.tries.set(id, tries);
    if (tries < DELETION_ATTEMPTS || this.reported.has(id)) return 'later';
    this.reported.add(id);
    return { outcome: 'failed', reason };
  }

  private forget(id: string): void {
    this.tries.delete(id);
    this.reported.delete(id);
    this.organisations.delete(id);
  }

  private async pending(): Promise<DeletionRequest[]> {
    const response = await this.fetch(`${this.control.url}/api/v1/products/work/deletions`, {
      headers: { authorization: `Bearer ${this.control.token}`, accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      this.logger.warn(`Control refused the deletion list: ${response.status}`);
      return [];
    }
    const body = (await response.json()) as { items?: unknown };
    return Array.isArray(body.items) ? body.items.filter(isDeletionRequest) : [];
  }

  private async send(id: string, report: DeletionReport): Promise<boolean> {
    try {
      const response = await this.fetch(
        `${this.control.url}/api/v1/products/work/deletions/${encodeURIComponent(id)}`,
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${this.control.token}`,
            'content-type': 'application/json',
            accept: 'application/json',
          },
          body: JSON.stringify(report),
          redirect: 'error',
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      );
      if (response.ok) {
        this.logger.log(
          `Work data deletion ${report.outcome}${report.outcome === 'failed' ? ` ${report.reason}` : ''}`,
        );
      }
      return response.ok;
    } catch {
      return false;
    }
  }
}
