import { loadPortalProcessEnvironment } from '@work/config';

import { authorization, selectedTenant, TENANT_HEADER } from './platform-session';

/**
 * A file from the Work API, passed through to the browser as the signed-in person (ADR-0086: the
 * document on a leave request).
 *
 * The API decides who may have it and answers 404 otherwise; this only forwards the person's own
 * credential and hands back the bytes as a download that is never cached, never sniffed and never
 * rendered as a page here. Anything but a file comes back as a plain 404.
 */

const BASE = loadPortalProcessEnvironment().WORK_API_URL;

const FILE_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png']);

const notFound = (): Response =>
  new Response('Not found', {
    status: 404,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });

export const passFile = async (path: string): Promise<Response> => {
  const credential = await authorization();
  if (credential === undefined) return notFound();

  const tenant = await selectedTenant();
  try {
    const answer = await fetch(`${BASE}/api/v1${path}`, {
      headers: {
        authorization: credential,
        ...(tenant === undefined ? {} : { [TENANT_HEADER]: tenant }),
      },
      cache: 'no-store',
    });
    const type = (answer.headers.get('content-type') ?? '').split(';')[0]?.trim() ?? '';
    if (!answer.ok || !FILE_TYPES.has(type)) return notFound();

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
    return notFound();
  }
};

/** A leave request id as it may appear in a path: a UUID, nothing else. */
export const isRequestId = (value: string): boolean =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

/**
 * `?file=<id>` for one file of several (owner, 8 Dec 2026: several files on one request), passed on
 * only when it is an id. Empty otherwise: the API then answers with the latest file.
 */
export const fileQuery = (request: Request): string => {
  const file = new URL(request.url).searchParams.get('file');

  return file !== null && isRequestId(file) ? `?file=${file}` : '';
};
