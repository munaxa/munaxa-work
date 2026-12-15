import { HttpError, joinUrl, requestJson } from './sources/http-json.js';
import type { Reading } from './store.js';

/**
 * Talks to Munaxa Work: `POST /api/v1/connector/{hello,numbers,punches}` with the site's
 * connection key in the `x-munaxa-connector-key` header. HTTPS only, with the certificate always
 * checked; plain http is allowed only to this computer, for a developer's own test server.
 */

declare const __CONNECTOR_VERSION__: string | undefined;
/** Set by the build (1.0.<build number>); 1.0.0 when run from source. */
export const VERSION: string =
  typeof __CONNECTOR_VERSION__ === 'string' ? __CONNECTOR_VERSION__ : '1.0.0';
export const KEY_HEADER = 'x-munaxa-connector-key';
/**
 * At most this many readings per request, and device users per Employees check request: both stay
 * under Work's 100 kB request limit even with the longest names (review L-6).
 */
export const BATCH = 200;
export const NUMBERS_BATCH = 300;

export type PunchResult = 'recorded' | 'already' | 'merged' | 'unmatched' | 'refused';

export interface PunchAnswer {
  readonly ref: string;
  readonly result: PunchResult;
  readonly reason?: string;
}

export interface NumberAnswer {
  readonly number: string;
  readonly matched: boolean;
  readonly employeeNumber?: string;
  readonly name?: Readonly<Record<string, string>>;
}

export interface Hello {
  readonly site: string;
  readonly keyMadeAt?: string;
  readonly serverTime?: string;
}

export interface Summary {
  readonly sentToday: number;
  readonly waiting: number;
  readonly unmatched: number;
  readonly errors: number;
}

/** Thrown with a key into the settings page's messages. */
export class MunaxaError extends Error {
  public constructor(
    public readonly key: string,
    public readonly status?: number,
  ) {
    super(key);
  }
}

const LOCAL = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export const checkAddress = (address: string): URL => {
  let url: URL;
  try {
    url = new URL(address.trim());
  } catch {
    throw new MunaxaError('munaxa.badAddress');
  }
  if (url.protocol === 'https:') return url;
  if (url.protocol === 'http:' && LOCAL.has(url.hostname)) return url;
  throw new MunaxaError('munaxa.httpsOnly');
};

export class MunaxaClient {
  public constructor(
    private readonly address: string,
    private readonly key: string,
    private readonly proxy?: string,
  ) {}

  private async post(path: string, body: unknown): Promise<unknown> {
    if (this.key === '') throw new MunaxaError('munaxa.noKey');
    const base = checkAddress(this.address).toString();
    let answer;
    try {
      answer = await requestJson('POST', joinUrl(base, `api/v1/connector/${path}`), {
        headers: { [KEY_HEADER]: this.key },
        body,
        ...(this.proxy === undefined || this.proxy === '' ? {} : { proxy: this.proxy }),
        timeoutMs: 60_000,
      });
    } catch (error) {
      throw new MunaxaError(error instanceof HttpError ? 'munaxa.unreachable' : 'munaxa.failed');
    }
    if (answer.status === 401) throw new MunaxaError('munaxa.keyRefused', 401);
    if (answer.status === 403) throw new MunaxaError('munaxa.notAllowed', 403);
    if (answer.status === 429) throw new MunaxaError('munaxa.busy', 429);
    if (answer.status < 200 || answer.status >= 300) {
      throw new MunaxaError('munaxa.failed', answer.status);
    }
    return answer.json;
  }

  public async hello(summary?: Summary): Promise<Hello> {
    const json = (await this.post('hello', {
      version: VERSION,
      ...(summary === undefined ? {} : { summary }),
    })) as Partial<Hello> | undefined;
    if (typeof json?.site !== 'string') throw new MunaxaError('munaxa.failed');
    return {
      site: json.site,
      ...(typeof json.keyMadeAt === 'string' ? { keyMadeAt: json.keyMadeAt } : {}),
      ...(typeof json.serverTime === 'string' ? { serverTime: json.serverTime } : {}),
    };
  }

  public async punches(readings: readonly Reading[]): Promise<readonly PunchAnswer[]> {
    const json = (await this.post('punches', {
      punches: readings.map((r) => ({
        ref: r.ref,
        number: r.number,
        at: r.at,
        direction: r.direction,
        ...(r.device === undefined ? {} : { device: r.device }),
        ...(r.name === undefined ? {} : { nameOnDevice: r.name }),
      })),
    })) as { results?: unknown } | undefined;
    if (!Array.isArray(json?.results)) throw new MunaxaError('munaxa.failed');
    return json.results as PunchAnswer[];
  }

  public async numbers(
    users: readonly { number: string; name?: string }[],
  ): Promise<readonly NumberAnswer[]> {
    const json = (await this.post('numbers', {
      numbers: users.map((u) => ({
        number: u.number,
        ...(u.name === undefined ? {} : { nameOnDevice: u.name }),
      })),
    })) as { numbers?: unknown } | undefined;
    if (!Array.isArray(json?.numbers)) throw new MunaxaError('munaxa.failed');
    return json.numbers as NumberAnswer[];
  }
}
