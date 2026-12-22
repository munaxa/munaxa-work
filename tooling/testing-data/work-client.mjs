/**
 * The small Work API client the testing-data loader uses: bearer token, optional tenant header, JSON,
 * and the three list shapes the API answers with (a bare array, `{ items, totalPages }` paging and
 * `{ items }` limit/offset paging). Node built-ins only.
 */

export const TENANT_HEADER = 'x-munaxa-tenant';
const PAGE_SIZE = 200;

export class ApiError extends Error {
  constructor(method, path, status, detail) {
    super(`${method} ${path} answered ${status}${detail ? `: ${detail}` : ''}`);
    this.status = status;
    this.detail = detail;
  }
}

/** Removes anything token-shaped from a message before it is printed. */
export const sanitize = (text) =>
  String(text)
    .replace(/eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g, '[redacted]')
    .replace(/\b(Bearer)\s+\S+/gi, '$1 [redacted]');

const detailOf = (text) => {
  try {
    const body = JSON.parse(text);
    const message = body.detail ?? body.message ?? body.title ?? '';
    return sanitize(Array.isArray(message) ? message.join('; ') : String(message)).slice(0, 300);
  } catch {
    return '';
  }
};

export const itemsOf = (body) => {
  if (Array.isArray(body)) return body;
  if (body && Array.isArray(body.items)) return body.items;
  return [];
};

/** How many times a 429 is waited out before the run fails. */
export const RATE_LIMIT_RETRIES = 5;
const MAX_WAIT_SECONDS = 65;
const realSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Seconds the API asked us to wait (`Retry-After`), bounded; 10 s when it named none. */
const retryAfterSeconds = (response) => {
  const asked = Number(response.headers?.get?.('retry-after'));
  return Number.isFinite(asked) && asked > 0 ? Math.min(asked, MAX_WAIT_SECONDS) : 10;
};

/** How many times a run signs in again after Work answered 401. */
export const RENEWALS = 3;

export const createWorkClient = ({
  baseUrl,
  token: initialToken,
  renew,
  tenantId,
  fetch,
  timeoutMs = 30_000,
  sleep = realSleep,
  onWait = () => {},
}) => {
  /**
   * The API limits each signed-in person to a number of calls a minute (1,000 by default) and a
   * loader run makes more than that. A 429 is refused before anything is processed, so the same
   * request is sent again after the wait the API names, writes included.
   */
  let token = initialToken;
  let renewals = 0;
  /**
   * A 401 (the token expired) is refused before anything is processed too: with `renew`, sign in
   * again and send the same request once more.
   */
  const request = async (method, path, body) => {
    for (let attempt = 0; ; attempt += 1) {
      const answer = await send(method, path, body);
      if (answer.status === 401 && renew !== undefined && renewals < RENEWALS) {
        renewals += 1;
        token = await renew();
        continue;
      }
      if (answer.status !== 429 || attempt >= RATE_LIMIT_RETRIES) return answer.read();
      const seconds = retryAfterSeconds(answer.response);
      onWait(seconds);
      await sleep(seconds * 1000);
    }
  };

  const send = async (method, path, body) => {
    const headers = { accept: 'application/json', authorization: `Bearer ${token}` };
    if (tenantId) headers[TENANT_HEADER] = tenantId;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await response.text();
    return {
      status: response.status,
      response,
      read: () => {
        if (!response.ok) throw new ApiError(method, path, response.status, detailOf(text));
        return text === '' ? undefined : JSON.parse(text);
      },
    };
  };

  /** Every item of a list, following whichever paging the route uses. */
  const list = async (path, query = {}) => {
    const all = [];
    for (let page = 1; ; page += 1) {
      const parameters = new URLSearchParams({
        ...query,
        page: String(page),
        size: String(PAGE_SIZE),
      });
      const body = await request('GET', `${path}?${parameters}`);
      const items = itemsOf(body);
      all.push(...items);
      const more =
        body && typeof body.totalPages === 'number'
          ? page < body.totalPages
          : !Array.isArray(body) && items.length === PAGE_SIZE;
      if (!more) return all;
    }
  };

  return {
    get: (path) => request('GET', path),
    /** A record that may not exist yet: undefined on 404. */
    getOptional: async (path) => {
      try {
        return await request('GET', path);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return undefined;
        throw error;
      }
    },
    post: (path, body) => request('POST', path, body ?? {}),
    put: (path, body) => request('PUT', path, body ?? {}),
    patch: (path, body) => request('PATCH', path, body ?? {}),
    list,
  };
};
