/** Munaxa Control's onboarding request for Work, and the checks and answers around it. */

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
export type Invitation = 'invited' | 'recently' | 'exists' | 'unavailable';

export type CloudSetupReport =
  | { readonly outcome: 'done'; readonly tenantId: string; readonly invitation: Invitation }
  | { readonly outcome: 'failed'; readonly reason: string };

export const ORGANISATION = /^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/;
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** An Identity answer that kept failing this many passes is reported instead of tried again. */
export const ATTEMPTS = 5;

export const INVITATIONS: Readonly<Record<string, Invitation>> = {
  sent: 'invited',
  'already-sent': 'recently',
  'not-needed': 'exists',
  'not-sent': 'unavailable',
};

export interface Owner {
  readonly organisationId: string;
  readonly accountId: string;
  readonly invitation: Invitation;
}

export interface IdentityAnswer {
  readonly status: number;
  readonly error: string | undefined;
  readonly body: Record<string, unknown>;
}

/** Identity's refusals of a new organisation, as the codes Control shows the operator. */
export const ORGANISATION_REFUSALS: Readonly<Record<string, string | null>> = {
  organisation_taken: 'ORGANISATION_TAKEN',
  organisation_reserved: 'ORGANISATION_RESERVED',
  approval_refused: 'APPROVAL_REFUSED',
  too_many_organisations: null,
};

/** Identity's refusals of the first administrator. */
export const OWNER_REFUSALS: Readonly<Record<string, string | null>> = {
  administrator_exists: 'ADMINISTRATOR_EXISTS',
  owner_disabled: 'OWNER_DISABLED',
  invalid_email: 'INVALID_REQUEST',
};

/**
 * The code to report for an answer that was not a success, or `null` to try again: an outage, a
 * busy or failing Identity, or a refusal that says to wait.
 */
export const refusalOf = (
  answer: IdentityAnswer | null,
  known: Readonly<Record<string, string | null>>,
): string | null => {
  if (answer === null || answer.status >= 500 || answer.status === 429) return null;
  const code = answer.error === undefined ? undefined : known[answer.error];
  return code === undefined ? 'IDENTITY_REFUSED' : code;
};

export const isId = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 255;

export const ownerOf = (body: Record<string, unknown>): Owner | undefined => {
  const invitation = typeof body.invitation === 'string' ? INVITATIONS[body.invitation] : undefined;
  if (!isId(body.organisationId) || !isId(body.accountId) || invitation === undefined) {
    return undefined;
  }
  return { organisationId: body.organisationId, accountId: body.accountId, invitation };
};

/** The request's values, checked, or `undefined` for one this deployment must never act on. */
export const fullName = (administrator: CloudSetupRequest['administrator']): string | undefined => {
  const name = [administrator.firstName, administrator.lastName]
    .map((part) => part?.trim() ?? '')
    .filter((part) => part.length > 0)
    .join(' ');
  return name.length > 0 && name.length <= 200 ? name : undefined;
};

/** The request's values, checked, or `undefined` for one this deployment must never act on. */
export const checkedRequest = (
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
export const companyOf = (
  row: { tenant_id: string | null; outcome: string } | undefined,
): Step<string> => {
  const made = row?.outcome === 'created' || row?.outcome === 'exists';
  if (made && typeof row?.tenant_id === 'string') return { ok: true, value: row.tenant_id };
  return { ok: false, reason: row?.outcome === 'taken' ? 'COMPANY_TAKEN' : 'INVALID_REQUEST' };
};

export type Step<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly reason: string | null };

export const isRequest = (value: unknown): value is CloudSetupRequest => {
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
