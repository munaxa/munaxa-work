/**
 * The one place this portal *changes* something through the Work API.
 *
 * The same rules as `api-request.ts`, which reads: every write is made as the signed-in person with
 * their own Platform credential, never as the portal; the tenant this browser chose travels as a
 * selection the API is free to refuse; and nothing is cached. The portal decides nothing — the API
 * checks the permission, validates the body and answers — and this file only keeps the answer's
 * meaning intact on its way back to the screen.
 *
 * It is imported by server actions only. A server action runs on this portal's server, so the
 * credential never reaches the browser, and Next.js refuses a server action posted from another
 * origin, which is what stops a hostile page from submitting these forms on somebody's behalf.
 */

import { loadPortalProcessEnvironment } from '@work/config';

import { authorization, selectedTenant, TENANT_HEADER } from './platform-session';

const BASE = loadPortalProcessEnvironment().WORK_API_URL;

/** How long a problem's own words may be when they are carried back to the screen. */
const DETAIL_LIMIT = 300;

export type WriteMethod = 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** What a write answered. */
export type WriteOutcome<TValue = unknown> =
  | { readonly kind: 'ok'; readonly value: TValue | undefined }
  | {
      readonly kind: 'failed';
      /** The HTTP status, or 0 when the API did not answer at all. */
      readonly status: number;
      /** The API's own explanation (RFC 9457 `detail`), already safe for a client by contract. */
      readonly detail?: string;
      /** The problem's machine-readable `code`, when the API sent one (`work.mfa_required`). */
      readonly code?: string;
    };

const problemOf = async (
  response: Response,
): Promise<{ readonly detail?: string; readonly code?: string }> => {
  try {
    const body = (await response.json()) as { readonly detail?: unknown; readonly code?: unknown };
    const detail =
      typeof body.detail === 'string' && body.detail.trim() !== ''
        ? body.detail.slice(0, DETAIL_LIMIT)
        : undefined;
    const code = typeof body.code === 'string' ? body.code.slice(0, 100) : undefined;
    return {
      ...(detail === undefined ? {} : { detail }),
      ...(code === undefined ? {} : { code }),
    };
  } catch {
    return {};
  }
};

/**
 * Sends one write as the signed-in caller.
 *
 * Signed out is answered without asking, exactly like a read: the request would be refused, and a
 * form that posted it anyway would only turn "sign in" into a less helpful error.
 */
export const apiSend = async <TValue = unknown>(
  method: WriteMethod,
  path: string,
  body?: unknown,
): Promise<WriteOutcome<TValue>> => {
  const credential = await authorization();
  if (credential === undefined) return { kind: 'failed', status: 401 };

  const tenant = await selectedTenant();
  const headers: Record<string, string> = {
    authorization: credential,
    accept: 'application/json',
    ...(tenant === undefined ? {} : { [TENANT_HEADER]: tenant }),
    ...(body === undefined ? {} : { 'content-type': 'application/json' }),
  };

  try {
    const response = await fetch(`${BASE}/api/v1${path}`, {
      method,
      cache: 'no-store',
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

    if (response.ok) {
      const text = await response.text();
      return { kind: 'ok', value: text === '' ? undefined : (JSON.parse(text) as TValue) };
    }
    return { kind: 'failed', status: response.status, ...(await problemOf(response)) };
  } catch {
    return { kind: 'failed', status: 0 };
  }
};

/**
 * Sends a file as the body of a write (3 Dec 2026: a person's profile picture), with its own type
 * as `Content-Type`. The API checks the type against the bytes and the size; this only carries it.
 */
export const apiUpload = async <TValue = unknown>(
  path: string,
  file: File,
): Promise<WriteOutcome<TValue>> => {
  const credential = await authorization();
  if (credential === undefined) return { kind: 'failed', status: 401 };

  const tenant = await selectedTenant();
  try {
    const response = await fetch(`${BASE}/api/v1${path}`, {
      method: 'POST',
      cache: 'no-store',
      headers: {
        authorization: credential,
        accept: 'application/json',
        'content-type': file.type,
        ...(tenant === undefined ? {} : { [TENANT_HEADER]: tenant }),
      },
      body: new Uint8Array(await file.arrayBuffer()),
    });
    if (response.ok) return { kind: 'ok', value: undefined };
    return { kind: 'failed', status: response.status, ...(await problemOf(response)) };
  } catch {
    return { kind: 'failed', status: 0 };
  }
};
