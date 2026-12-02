import { cookies } from 'next/headers';
import { loadPortalProcessEnvironment } from '@work/config';

import {
  PLATFORM_SESSION_COOKIE,
  TENANT_HEADER,
  TENANT_SELECTION_COOKIE,
  isTenantId,
} from './session';

/**
 * The portal's one way to reach the Work API: on the server, with the reader's own session.
 *
 * The session cookie is forwarded as a bearer credential and the organisation chosen in the
 * administration portal, if any, as the tenant header. The portal holds no credential of its own
 * and decides nothing: every answer below is the API's, and a 403 or 404 is shown as one.
 */

export type ApiOutcome<TValue> =
  | { readonly kind: 'ok'; readonly value: TValue }
  | { readonly kind: 'unauthenticated' }
  | { readonly kind: 'no-membership' }
  | { readonly kind: 'forbidden' }
  | { readonly kind: 'missing' }
  /** A well-formed request a business rule refused. `reason` is a catalogue key. */
  | { readonly kind: 'rejected'; readonly reason: string }
  | { readonly kind: 'unavailable' };

const NO_TENANT = 'no tenant resolved';

const headersFor = async (): Promise<Record<string, string> | undefined> => {
  const jar = await cookies();
  const session = jar.get(PLATFORM_SESSION_COOKIE)?.value;
  const tenant = jar.get(TENANT_SELECTION_COOKIE)?.value;

  if (session === undefined || session.trim() === '') return undefined;
  return {
    authorization: `Bearer ${session}`,
    ...(isTenantId(tenant) ? { [TENANT_HEADER]: tenant.trim() } : {}),
  };
};

const detailOf = async (response: Response): Promise<string> => {
  try {
    const body: unknown = await response.json();
    const detail =
      typeof body === 'object' && body !== null
        ? (body as { readonly detail?: unknown }).detail
        : undefined;

    return typeof detail === 'string' ? detail : '';
  } catch {
    return '';
  }
};

const outcomeOf = async <TValue>(response: Response): Promise<ApiOutcome<TValue>> => {
  if (response.ok) return { kind: 'ok', value: (await response.json()) as TValue };

  switch (response.status) {
    case 401:
      return (await detailOf(response)).toLowerCase().includes(NO_TENANT)
        ? { kind: 'no-membership' }
        : { kind: 'unauthenticated' };
    case 403:
      return { kind: 'forbidden' };
    case 404:
      return { kind: 'missing' };
    case 409:
    case 422:
      return { kind: 'rejected', reason: await detailOf(response) };
    default:
      return { kind: 'unavailable' };
  }
};

const call = async <TValue>(path: string, init: RequestInit): Promise<ApiOutcome<TValue>> => {
  const headers = await headersFor();

  if (headers === undefined) return { kind: 'unauthenticated' };
  try {
    const response = await fetch(`${loadPortalProcessEnvironment().WORK_API_URL}/api/v1${path}`, {
      ...init,
      cache: 'no-store',
      headers: {
        ...headers,
        ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
      },
    });

    return await outcomeOf<TValue>(response);
  } catch {
    return { kind: 'unavailable' };
  }
};

export const apiGet = <TValue>(path: string): Promise<ApiOutcome<TValue>> =>
  call<TValue>(path, { method: 'GET' });

export const apiPost = <TValue>(path: string, body: unknown): Promise<ApiOutcome<TValue>> =>
  call<TValue>(path, { method: 'POST', body: JSON.stringify(body) });

export const signInUrl = (): string | undefined =>
  loadPortalProcessEnvironment().PLATFORM_SIGN_IN_URL;

/**
 * Uploads one file as the body of a POST, as the reader (ADR-0086: a document for a leave request).
 * The API checks the type by the file's first bytes and its size; this only sends it.
 */
export const apiUpload = async <TValue>(path: string, file: File): Promise<ApiOutcome<TValue>> => {
  const headers = await headersFor();

  if (headers === undefined) return { kind: 'unauthenticated' };
  try {
    const response = await fetch(`${loadPortalProcessEnvironment().WORK_API_URL}/api/v1${path}`, {
      method: 'POST',
      cache: 'no-store',
      headers: {
        ...headers,
        'content-type': file.type,
        'x-file-name': encodeURIComponent(file.name.slice(0, 120)),
      },
      body: new Uint8Array(await file.arrayBuffer()),
    });

    return await outcomeOf<TValue>(response);
  } catch {
    return { kind: 'unavailable' };
  }
};

const FILE_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png']);

/** A file from the API, passed to the browser as a download that is never cached or rendered. */
export const apiFile = async (path: string): Promise<Response> => {
  const headers = await headersFor();
  const missing = new Response('Not found', {
    status: 404,
    headers: { 'cache-control': 'no-store' },
  });

  if (headers === undefined) return missing;
  try {
    const answer = await fetch(`${loadPortalProcessEnvironment().WORK_API_URL}/api/v1${path}`, {
      cache: 'no-store',
      headers,
    });
    const type = (answer.headers.get('content-type') ?? '').split(';')[0]?.trim() ?? '';

    if (!answer.ok || !FILE_TYPES.has(type)) return missing;
    return new Response(await answer.arrayBuffer(), {
      status: 200,
      headers: {
        'content-type': type,
        'content-disposition': answer.headers.get('content-disposition') ?? 'attachment',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'; sandbox",
        'referrer-policy': 'no-referrer',
      },
    });
  } catch {
    return missing;
  }
};
