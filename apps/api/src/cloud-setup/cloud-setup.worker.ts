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
import { DATABASE_POOL } from '../persistence/database.module.js';

/**
 * Carries out Munaxa Control's "New customer" for Work in the cloud (17 Dec 2026), the way School
 * carries out a new school.
 *
 * Every 30 seconds it asks Control, with the deployment's existing credential (CONTROL_PLANE_TOKEN),
 * which new companies it has been asked to make, and for each one:
 *
 *   1. asks Identity for the customer's own organisation, with Work's own Identity client
 *      (`created`, or `exists` when this client already serves it: a retry);
 *   2. asks Identity for the company's first administrator (`/api/auth/oidc/work-owner`): the Work
 *      roles, the owner's account with a password nobody knows, `work-org-admin` and the invitation
 *      email in which the owner chooses their own password;
 *   3. makes the Work company: a new tenant bound to that organisation (ADR-0080), with the owner as
 *      its first member (`app_set_up_cloud_tenant`, which only ever adds);
 *   4. tells Control the tenant id, so Control links it to the customer and starts the plan.
 *
 * Each step is safe to repeat, so a crash halfway is carried out again on the next pass. Anything
 * Identity or the database refuses is reported as a short code for the operator; nothing else is
 * ever sent to Control. Off unless WORK_CLOUD_SETUP=enabled. No address or secret is logged.
 */

export interface CloudSetupRequest {
  readonly id: string;
  readonly tenant: { readonly slug: string; readonly name: string };
  readonly organisation: string;
  /** Control's signed approval to serve the customer's existing organisation (ADR-0011). */
  readonly approval?: string;
  readonly administrator: {
    readonly email: string | null;
    readonly firstName: string | null;
    readonly lastName: string | null;
  };
}

/** What Identity's invitation came to, in the words Control's report takes. */
type Invitation = 'invited' | 'recently' | 'exists' | 'unavailable';

export type CloudSetupReport =
  | { readonly outcome: 'done'; readonly tenantId: string; readonly invitation: Invitation }
  | { readonly outcome: 'failed'; readonly reason: string };

/** Injected in tests; `globalThis.fetch` otherwise. */
export const CLOUD_SETUP_FETCH = Symbol('CLOUD_SETUP_FETCH');

const TICK_MS = 30_000;
const TIMEOUT_MS = 8_000;
const ORGANISATION = /^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** An Identity answer that kept failing this many passes is reported instead of tried again. */
const ATTEMPTS = 5;

const INVITATIONS: Readonly<Record<string, Invitation>> = {
  sent: 'invited',
  'already-sent': 'recently',
  'not-needed': 'exists',
  'not-sent': 'unavailable',
};

interface Owner {
  readonly organisationId: string;
  readonly accountId: string;
  readonly invitation: Invitation;
}

interface IdentityAnswer {
  readonly status: number;
  readonly error: string | undefined;
  readonly body: Record<string, unknown>;
}

/** Identity's refusals of a new organisation, as the codes Control shows the operator. */
const ORGANISATION_REFUSALS: Readonly<Record<string, string | null>> = {
  organisation_taken: 'ORGANISATION_TAKEN',
  organisation_reserved: 'ORGANISATION_RESERVED',
  approval_refused: 'APPROVAL_REFUSED',
  too_many_organisations: null,
};

/** Identity's refusals of the first administrator. */
const OWNER_REFUSALS: Readonly<Record<string, string | null>> = {
  administrator_exists: 'ADMINISTRATOR_EXISTS',
  owner_disabled: 'OWNER_DISABLED',
  invalid_email: 'INVALID_REQUEST',
};

/**
 * The code to report for an answer that was not a success, or `null` to try again: an outage, a
 * busy or failing Identity, or a refusal that says to wait.
 */
const refusalOf = (
  answer: IdentityAnswer | null,
  known: Readonly<Record<string, string | null>>,
): string | null => {
  if (answer === null || answer.status >= 500 || answer.status === 429) return null;
  const code = answer.error === undefined ? undefined : known[answer.error];
  return code === undefined ? 'IDENTITY_REFUSED' : code;
};

const isId = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 255;

const ownerOf = (body: Record<string, unknown>): Owner | undefined => {
  const invitation = typeof body.invitation === 'string' ? INVITATIONS[body.invitation] : undefined;
  if (!isId(body.organisationId) || !isId(body.accountId) || invitation === undefined) {
    return undefined;
  }
  return { organisationId: body.organisationId, accountId: body.accountId, invitation };
};

/** The request's values, checked, or `undefined` for one this deployment must never act on. */
const fullName = (administrator: CloudSetupRequest['administrator']): string | undefined => {
  const name = [administrator.firstName, administrator.lastName]
    .map((part) => part?.trim() ?? '')
    .filter((part) => part.length > 0)
    .join(' ');
  return name.length > 0 && name.length <= 200 ? name : undefined;
};

/** The request's values, checked, or `undefined` for one this deployment must never act on. */
const checkedRequest = (
  request: CloudSetupRequest,
): { organisation: string; email: string; name: string; ownerName?: string } | undefined => {
  const organisation = request.organisation;
  const email = request.administrator.email?.trim() ?? '';
  const name = request.tenant.name.trim();
  const organisationOk = ORGANISATION.test(organisation) && !organisation.startsWith('munaxa');
  const emailOk = EMAIL.test(email) && email.length <= 254;
  const nameOk = name.length > 0 && name.length <= 200;
  if (!organisationOk || !emailOk || !nameOk) return undefined;
  const ownerName = fullName(request.administrator);
  return ownerName === undefined
    ? { organisation, email, name }
    : { organisation, email, name, ownerName };
};

/** What the database answered, as the step's value or the code to report. */
const companyOf = (
  row: { tenant_id: string | null; outcome: string } | undefined,
): Step<string> => {
  const made = row?.outcome === 'created' || row?.outcome === 'exists';
  if (made && typeof row?.tenant_id === 'string') return { ok: true, value: row.tenant_id };
  return { ok: false, reason: row?.outcome === 'taken' ? 'COMPANY_TAKEN' : 'INVALID_REQUEST' };
};

type Step<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly reason: string | null };

@Injectable()
export class CloudSetupWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CloudSetupWorker.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private readonly enabled: boolean;
  private readonly control: { readonly url: string; readonly token: string };
  private readonly identity: {
    readonly url: string;
    readonly issuer: string;
    readonly authorization: string;
  };
  private readonly tries = new Map<string, number>();
  private readonly fetch: typeof fetch;

  public constructor(
    @Inject(ENVIRONMENT) environment: Environment,
    @Inject(DATABASE_POOL) private readonly pool: Pool,
    @Optional() @Inject(CLOUD_SETUP_FETCH) fetchImpl?: typeof fetch,
  ) {
    this.fetch = fetchImpl ?? globalThis.fetch;
    // The environment refused to load a half-configured cloud setup (`cloudSetupIssues`).
    this.enabled =
      environment.WORK_CLOUD_SETUP === 'enabled' && environment.LICENSING_MODE === 'CONTROL_PLANE';
    this.control = {
      url: (environment.CONTROL_PLANE_URL ?? '').replace(/\/+$/, ''),
      token: environment.CONTROL_PLANE_TOKEN ?? '',
    };
    const issuer = environment.PLATFORM_AUTH_ISSUER ?? '';
    const id = environment.WORK_CLOUD_SETUP_CLIENT_ID ?? '';
    const secret = environment.WORK_CLOUD_SETUP_CLIENT_SECRET ?? '';
    this.identity = {
      url: issuer.replace(/\/+$/, ''),
      issuer,
      authorization: `Basic ${Buffer.from(`${encodeURIComponent(id)}:${encodeURIComponent(secret)}`).toString('base64')}`,
    };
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
      let done = 0;
      for (const request of await this.pending()) {
        const report = await this.carryOut(request);
        if (report === null) continue;
        if (await this.send(request.id, report)) done += 1;
      }
      return done;
    } catch (error) {
      this.logger.warn(`New Work company pass failed: ${(error as Error).name}`);
      return 0;
    } finally {
      this.running = false;
    }
  }

  /** What to do with one request; `null` to try it again on the next pass. */
  public async carryOut(request: CloudSetupRequest): Promise<CloudSetupReport | null> {
    const checked = checkedRequest(request);
    if (checked === undefined) return { outcome: 'failed', reason: 'INVALID_REQUEST' };

    const made = await this.makeOrganisation(checked.organisation, checked.name, request.approval);
    if (!made.ok) return this.again(request.id, made.reason);

    const owner = await this.giveOwner(checked.organisation, checked.email, checked.ownerName);
    if (!owner.ok) return this.again(request.id, owner.reason);

    const tenant = await this.makeCompany(request.id, owner.value);
    if (!tenant.ok) return this.again(request.id, tenant.reason);

    this.tries.delete(request.id);
    return { outcome: 'done', tenantId: tenant.value, invitation: owner.value.invitation };
  }

  /** A failure code is reported; an outage (`null`) is tried again, a few passes at most. */
  private again(id: string, reason: string | null): CloudSetupReport | null {
    if (reason !== null) {
      this.tries.delete(id);
      return { outcome: 'failed', reason };
    }
    const tries = (this.tries.get(id) ?? 0) + 1;
    this.tries.set(id, tries);
    if (tries < ATTEMPTS) return null;
    this.tries.delete(id);
    return { outcome: 'failed', reason: 'IDENTITY_UNAVAILABLE' };
  }

  private async makeOrganisation(
    key: string,
    name: string,
    approval: string | undefined,
  ): Promise<Step<true>> {
    const usable = typeof approval === 'string' && approval.length <= 4_096;
    const answer = await this.identityCall('/api/auth/oidc/organisations', {
      key,
      name,
      ...(usable ? { approval } : {}),
    });
    if (answer !== null && (answer.status === 200 || answer.status === 201)) {
      return { ok: true, value: true };
    }
    return { ok: false, reason: refusalOf(answer, ORGANISATION_REFUSALS) };
  }

  private async giveOwner(
    organisation: string,
    email: string,
    name: string | undefined,
  ): Promise<Step<Owner>> {
    const answer = await this.identityCall('/api/auth/oidc/work-owner', {
      organisation,
      email,
      ...(name === undefined ? {} : { name }),
    });
    if (answer?.status !== 200) return { ok: false, reason: refusalOf(answer, OWNER_REFUSALS) };
    const owner = ownerOf(answer.body);
    return owner === undefined
      ? { ok: false, reason: 'IDENTITY_ANSWER_UNREADABLE' }
      : { ok: true, value: owner };
  }

  private async makeCompany(onboardingId: string, owner: Owner): Promise<Step<string>> {
    let row: { tenant_id: string | null; outcome: string } | undefined;
    try {
      const result = await this.pool.query<{ tenant_id: string | null; outcome: string }>(
        'select tenant_id, outcome from app_set_up_cloud_tenant($1, $2, $3, $4)',
        [
          this.identity.issuer,
          owner.organisationId,
          owner.accountId,
          `cloud-setup:${onboardingId}`,
        ],
      );
      row = result.rows[0];
    } catch (error) {
      if ((error as { message?: string }).message === 'person_exists') {
        return { ok: false, reason: 'PERSON_EXISTS' };
      }
      this.logger.warn(`New Work company could not be written: ${(error as Error).name}`);
      return { ok: false, reason: null };
    }
    if (row?.outcome === 'created')
      this.logger.log(`New Work company ${String(row.tenant_id)} made`);
    return companyOf(row);
  }

  /** Identity's answer: its status and body, or `null` when it could not be reached. */
  private async identityCall(
    path: string,
    body: Record<string, unknown>,
  ): Promise<IdentityAnswer | null> {
    try {
      const response = await this.fetch(`${this.identity.url}${path}`, {
        method: 'POST',
        headers: {
          authorization: this.identity.authorization,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify(body),
        // A redirect would carry the client secret somewhere this deployment was not told about.
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const parsed: unknown = await response.json().catch(() => ({}));
      const record =
        typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {};
      return {
        status: response.status,
        error: typeof record.error === 'string' ? record.error : undefined,
        body: record,
      };
    } catch (error) {
      this.logger.warn(`Identity unreachable for a new Work company: ${(error as Error).name}`);
      return null;
    }
  }

  private async pending(): Promise<CloudSetupRequest[]> {
    const response = await this.fetch(`${this.control.url}/api/v1/products/work/onboardings`, {
      headers: { authorization: `Bearer ${this.control.token}`, accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      this.logger.warn(`Control refused the new company list: ${response.status}`);
      return [];
    }
    const body = (await response.json()) as { items?: unknown };
    return Array.isArray(body.items) ? body.items.filter(isRequest) : [];
  }

  private async send(id: string, report: CloudSetupReport): Promise<boolean> {
    try {
      const response = await this.fetch(
        `${this.control.url}/api/v1/products/work/onboardings/${encodeURIComponent(id)}`,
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
      if (!response.ok) {
        this.logger.warn(`Control refused a new company report: ${response.status}`);
      } else {
        this.logger.log(
          `New Work company ${report.outcome}${report.outcome === 'failed' ? ` ${report.reason}` : ''}`,
        );
      }
      return response.ok;
    } catch (error) {
      this.logger.warn(`Control unreachable for a new company report: ${(error as Error).name}`);
      return false;
    }
  }
}

const isRequest = (value: unknown): value is CloudSetupRequest => {
  const v = value as Partial<CloudSetupRequest> | null;
  return (
    typeof v?.id === 'string' &&
    UUID.test(v.id) &&
    typeof v.tenant?.slug === 'string' &&
    typeof v.tenant.name === 'string' &&
    typeof v.organisation === 'string' &&
    typeof v.administrator === 'object' &&
    v.administrator !== null
  );
};
