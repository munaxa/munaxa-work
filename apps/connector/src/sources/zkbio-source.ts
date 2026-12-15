import type { WebSystemSettings } from '../config.js';
import type { RawReading } from '../normalize.js';
import { wallText } from '../time-zone.js';

import { HttpError, isPrivateHost, joinUrl, requestJson } from './http-json.js';
import {
  MAX_ROWS,
  SourceError,
  type DeviceUserRow,
  type Source,
  type SourceTest,
} from './source.js';

/**
 * ZKBio Time (and ZKBio Time.Net / BioTime) through its web API, read only: a user that can view
 * transactions signs in, then the connector pages through `/iclock/api/transactions/`. Times are
 * wall-clock text in the server's zone. Built from the public API description; to be checked
 * against a real ZKBio Time server before a customer uses it.
 */

const PAGE = 500;

type Row = Record<string, unknown>;

const listOf = (json: unknown): { rows: Row[]; next: boolean } => {
  const body = (json ?? {}) as { data?: unknown; results?: unknown; next?: unknown };
  const rows = Array.isArray(body.data)
    ? body.data
    : Array.isArray(body.results)
      ? body.results
      : [];
  return { rows: rows as Row[], next: typeof body.next === 'string' && body.next !== '' };
};

const nameOf = (row: Row): string =>
  [row['first_name'], row['last_name']]
    .filter((part) => typeof part === 'string' && part.trim() !== '')
    .join(' ');

export class ZkBioSource implements Source {
  public readonly wallClockDates = true;
  private token: string | undefined;

  public constructor(
    private readonly settings: WebSystemSettings,
    private readonly password: string,
    private readonly zone: string,
    private readonly proxy?: string,
  ) {}

  private options(): { insecure: boolean; proxy?: string } {
    return {
      insecure: this.settings.trustServerCertificate && isPrivateHost(this.settings.address),
      ...(this.proxy === undefined ? {} : { proxy: this.proxy }),
    };
  }

  /** Signs in: the JWT door first, then the older token door. */
  private async signIn(): Promise<string> {
    if (this.token !== undefined) return this.token;
    const base = this.settings.address.trim();
    if (base === '' || this.settings.user.trim() === '') throw new SourceError('web.missing');
    const body = { username: this.settings.user.trim(), password: this.password };
    const attempts: readonly (readonly [string, string])[] = [
      ['jwt-api-token-auth/', 'JWT'],
      ['api-token-auth/', 'Token'],
    ];
    for (const [path, scheme] of attempts) {
      const answer = await requestJson('POST', joinUrl(base, path), {
        ...this.options(),
        body,
      }).catch((error: unknown) => {
        throw new SourceError(
          'web.cannotConnect',
          error instanceof Error ? error.message : undefined,
        );
      });
      const token = (answer.json as { token?: unknown } | undefined)?.token;
      if (answer.status === 200 && typeof token === 'string') {
        this.token = `${scheme} ${token}`;
        return this.token;
      }
      if (answer.status === 400 || answer.status === 401)
        throw new SourceError('web.signInRefused');
    }
    throw new SourceError('web.signInRefused');
  }

  private async pages(path: string, query: Record<string, string>, limit: number): Promise<Row[]> {
    const authorization = await this.signIn();
    const rows: Row[] = [];
    for (let page = 1; rows.length < limit; page += 1) {
      const url = joinUrl(this.settings.address.trim(), path, {
        ...query,
        page: String(page),
        page_size: String(PAGE),
      });
      const answer = await requestJson('GET', url, {
        ...this.options(),
        headers: { authorization },
      }).catch((error: unknown) => {
        throw new SourceError(
          'web.cannotConnect',
          error instanceof HttpError ? error.key : undefined,
        );
      });
      if (answer.status === 401 || answer.status === 403) {
        this.token = undefined;
        throw new SourceError('web.signInRefused');
      }
      if (answer.status !== 200) throw new SourceError('web.queryFailed', String(answer.status));
      const { rows: found, next } = listOf(answer.json);
      rows.push(...found);
      if (!next || found.length === 0) break;
    }
    return rows.slice(0, limit);
  }

  public async read(from: Date, until: Date): Promise<readonly RawReading[]> {
    const rows = await this.pages(
      'iclock/api/transactions/',
      {
        start_time: `${wallText(from, this.zone)}:00`,
        end_time: `${wallText(until, this.zone)}:00`,
      },
      MAX_ROWS,
    );
    return rows
      .map((row) => ({
        number: row['emp_code'],
        time: row['punch_time'],
        direction: row['punch_state'],
        device: row['terminal_alias'] ?? row['terminal_sn'],
        name: nameOf(row),
      }))
      .sort((a, b) => String(a.time).localeCompare(String(b.time)));
  }

  public async users(): Promise<readonly DeviceUserRow[]> {
    const rows = await this.pages('personnel/api/employees/', {}, MAX_ROWS);
    return rows.map((row) => ({ number: row['emp_code'], name: nameOf(row) }));
  }

  public async test(): Promise<SourceTest> {
    const rows = await this.read(new Date(Date.now() - 2 * 86_400_000), new Date());
    return { count: rows.length, latest: rows.slice(-3).reverse() };
  }

  public async close(): Promise<void> {
    this.token = undefined;
  }
}
