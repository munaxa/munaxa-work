import { randomUUID } from 'node:crypto';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import type { WriteOutcome } from './api-write';
import { MFA_REQUIRED } from './api-request';
import { PORTAL_COOKIE, safeReturnTo } from './session-continuity';

/**
 * What a form tells the person after it was sent, and how that message survives the redirect.
 *
 * Every form here posts to a server action, which writes through the API and then redirects back to
 * the page it came from (post, redirect, get: a reload never sends the form twice). The message has
 * to cross that redirect. It travels in a short-lived, `httpOnly` cookie rather than in the address:
 * the API's own explanation of a refusal is meant for the person who caused it, and an address is
 * something people copy, share and have logged. A one-time identifier in the address ties the
 * message to the page it was meant for, so a stale message never reappears on another page.
 */

export const FLASH_COOKIE = 'munaxa_work_flash';
const FLASH_SECONDS = 60;
export const FLASH_PARAMETER = 'r';

export interface Flash {
  readonly id: string;
  readonly tone: 'success' | 'danger';
  /** A catalogue key under `admin.result` or `admin.problem`. */
  readonly message: string;
  readonly status?: number;
  /** The API's own explanation of a refusal. Never shown for a success. */
  readonly detail?: string;
}

const encode = (flash: Flash): string => Buffer.from(JSON.stringify(flash)).toString('base64url');

const decode = (value: string | undefined): Flash | undefined => {
  if (value === undefined) return undefined;
  try {
    const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as Partial<Flash>;
    if (typeof parsed.id !== 'string' || typeof parsed.message !== 'string') return undefined;
    return {
      id: parsed.id,
      tone: parsed.tone === 'success' ? 'success' : 'danger',
      message: parsed.message,
      ...(typeof parsed.status === 'number' ? { status: parsed.status } : {}),
      ...(typeof parsed.detail === 'string' ? { detail: parsed.detail } : {}),
    };
  } catch {
    return undefined;
  }
};

/** The address to return to, with the one-time message identifier added. Always this portal's. */
export const withFlash = (back: string, id: string): string => {
  const safe = safeReturnTo(back);
  const url = new URL(safe, 'http://portal.invalid');
  url.searchParams.set(FLASH_PARAMETER, id);
  return `${url.pathname}${url.search}`;
};

/** The catalogue key for a refusal, chosen by what the status means to the person. */
export const problemKey = (status: number): string => {
  if (status === 401) return 'admin.problem.signedOut';
  if (status === 402) return 'admin.problem.notLicensed';
  if (status === 403) return 'admin.problem.forbidden';
  if (status === 404) return 'admin.problem.notFound';
  if (status === 409) return 'admin.problem.conflict';
  if (status === 400 || status === 422) return 'admin.problem.invalid';
  if (status === 429) return 'admin.problem.tooMany';
  return 'admin.problem.unavailable';
};

/**
 * Records what happened and sends the person back.
 *
 * `redirect` throws by design (it is how Next.js leaves a server action), so this is always the
 * last statement of an action and never sits inside a `try`.
 */
export const finish = async (
  outcome: WriteOutcome,
  back: string,
  successKey: string,
  next?: string,
): Promise<never> => {
  const id = randomUUID();
  const flash: Flash =
    outcome.kind === 'ok'
      ? { id, tone: 'success', message: successKey }
      : {
          id,
          tone: 'danger',
          message:
            outcome.code === MFA_REQUIRED
              ? 'admin.problem.mfaRequired'
              : problemKey(outcome.status),
          status: outcome.status,
          ...(outcome.detail === undefined ? {} : { detail: outcome.detail }),
        };

  (await cookies()).set(FLASH_COOKIE, encode(flash), { ...PORTAL_COOKIE, maxAge: FLASH_SECONDS });
  redirect(withFlash(outcome.kind === 'ok' && next !== undefined ? next : back, id));
};

/** Refuses a form before it reaches the API, with the same kind of message the API would give. */
export const refuse = async (back: string, message: string): Promise<never> => {
  const id = randomUUID();
  (await cookies()).set(FLASH_COOKIE, encode({ id, tone: 'danger', message }), {
    ...PORTAL_COOKIE,
    maxAge: FLASH_SECONDS,
  });
  redirect(withFlash(back, id));
};

/** The message meant for this page, if there is one. */
export const readFlash = async (id: string | undefined): Promise<Flash | undefined> => {
  if (id === undefined) return undefined;
  const flash = decode((await cookies()).get(FLASH_COOKIE)?.value);
  return flash?.id === id ? flash : undefined;
};
