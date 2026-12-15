import { request as httpRequest, type IncomingHttpHeaders } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { connect as tlsConnect } from 'node:tls';
import type { Socket } from 'node:net';

/**
 * A small JSON-over-HTTP helper with no outside package: used for Munaxa and for the attendance
 * systems that have a web API (ZKBio Time, BioStar 2). It can go through the company's web proxy
 * (HTTP CONNECT), and it can accept a self-signed certificate only when a setting says so for an
 * attendance system on the company's own network. Munaxa's certificate is always checked.
 */

export interface HttpOptions {
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: unknown;
  /** Accept a certificate that cannot be checked (a local system's own certificate). */
  readonly insecure?: boolean;
  /** http://host:port of the company's web proxy. */
  readonly proxy?: string;
  readonly timeoutMs?: number;
}

export interface HttpAnswer {
  readonly status: number;
  readonly headers: IncomingHttpHeaders;
  readonly json: unknown;
}

export class HttpError extends Error {
  public constructor(
    public readonly key: string,
    public readonly status?: number,
    detail?: string,
  ) {
    super(detail === undefined ? key : `${key}: ${detail}`);
  }
}

const MAX_BODY = 20 * 1024 * 1024;

/** Opens a tunnel through the proxy to host:port and answers the raw socket. */
const tunnel = (proxy: string, host: string, port: number, timeoutMs: number): Promise<Socket> =>
  new Promise((resolve, reject) => {
    let via: URL;
    try {
      via = new URL(proxy);
    } catch {
      reject(new HttpError('http.badProxy'));
      return;
    }
    const req = httpRequest({
      host: via.hostname,
      port: Number(via.port === '' ? 8080 : via.port),
      method: 'CONNECT',
      path: `${host}:${String(port)}`,
      headers: { host: `${host}:${String(port)}` },
      timeout: timeoutMs,
    });
    req.on('connect', (res, socket) => {
      if (res.statusCode === 200) resolve(socket);
      else {
        socket.destroy();
        reject(new HttpError('http.proxyRefused', res.statusCode));
      }
    });
    req.on('timeout', () => req.destroy(new HttpError('http.timeout')));
    req.on('error', (error) =>
      reject(
        error instanceof HttpError
          ? error
          : new HttpError('http.proxyFailed', undefined, error.message),
      ),
    );
    req.end();
  });

export const requestJson = async (
  method: 'GET' | 'POST',
  address: string,
  options: HttpOptions = {},
): Promise<HttpAnswer> => {
  const url = new URL(address);
  const secure = url.protocol === 'https:';
  if (!secure && url.protocol !== 'http:') throw new HttpError('http.badAddress');
  const timeoutMs = options.timeoutMs ?? 30_000;
  const port = Number(url.port === '' ? (secure ? 443 : 80) : url.port);
  const payload =
    options.body === undefined ? undefined : Buffer.from(JSON.stringify(options.body));
  const headers: Record<string, string> = {
    accept: 'application/json',
    'user-agent': 'MunaxaAttendanceConnector/1.0',
    ...options.headers,
    ...(payload === undefined
      ? {}
      : { 'content-type': 'application/json', 'content-length': String(payload.length) }),
  };
  const raw =
    options.proxy !== undefined && options.proxy !== '' && secure
      ? await tunnel(options.proxy, url.hostname, port, timeoutMs)
      : undefined;
  const rejectUnauthorized = options.insecure !== true;

  return new Promise((resolve, reject) => {
    const common = {
      method,
      hostname: url.hostname,
      port,
      path: `${url.pathname}${url.search}`,
      headers,
      timeout: timeoutMs,
    };
    const req = secure
      ? httpsRequest({
          ...common,
          rejectUnauthorized,
          minVersion: 'TLSv1.2',
          ...(raw === undefined
            ? {}
            : {
                createConnection: () =>
                  tlsConnect({
                    socket: raw,
                    servername: url.hostname,
                    rejectUnauthorized,
                    minVersion: 'TLSv1.2',
                  }),
              }),
        })
      : httpRequest(common);
    req.on('response', (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      res.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_BODY) {
          req.destroy(new HttpError('http.tooLarge'));
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json: unknown = undefined;
        if (text.trim() !== '') {
          try {
            json = JSON.parse(text) as unknown;
          } catch {
            json = undefined;
          }
        }
        resolve({ status: res.statusCode ?? 0, headers: res.headers, json });
      });
      res.on('error', (error) => reject(new HttpError('http.failed', undefined, error.message)));
    });
    req.on('timeout', () => req.destroy(new HttpError('http.timeout')));
    req.on('error', (error) =>
      reject(
        error instanceof HttpError ? error : new HttpError('http.failed', undefined, error.message),
      ),
    );
    req.end(payload);
  });
};

/** Joins a base address the person typed with a path, whatever slashes they used. */
export const joinUrl = (
  base: string,
  path: string,
  query?: Readonly<Record<string, string>>,
): string => {
  const url = new URL(path.replace(/^\/+/, ''), base.endsWith('/') ? base : `${base}/`);
  for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, value);
  return url.toString();
};

/**
 * Whether an address is on the company's own network: a private or loopback IP, a name without
 * dots, or a .local / .lan / .internal / .home.arpa name. Only there may a certificate that cannot
 * be checked be trusted (review L-5).
 */
export const isPrivateHost = (address: string): boolean => {
  let host: string;
  try {
    host = new URL(address).hostname.toLowerCase().replace(/^\[|\]$/g, '');
  } catch {
    return false;
  }
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (v4 !== null) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return (
      a === 10 ||
      a === 127 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254)
    );
  }
  if (host.includes(':')) return host === '::1' || /^f[cd]/.test(host) || /^fe[89ab]/.test(host);
  if (!host.includes('.')) return true;
  return /\.(local|lan|internal|home\.arpa)$/.test(host);
};
