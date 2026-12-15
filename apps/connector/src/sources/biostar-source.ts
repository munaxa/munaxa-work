import type { WebSystemSettings } from '../config.js';
import type { RawReading } from '../normalize.js';

import { isPrivateHost, joinUrl, requestJson } from './http-json.js';
import {
  MAX_ROWS,
  SourceError,
  type DeviceUserRow,
  type Source,
  type SourceTest,
} from './source.js';

/**
 * Suprema BioStar 2 through its web API, read only: sign in for a session, then search the event
 * log for successful identifications in the time window. Times come as true instants (UTC).
 * The event codes and the T&A key numbers follow the public API description and must be checked
 * against a real BioStar 2 server before a customer uses it.
 */

/** Successful verification and identification events, by how the person was recognised. */
export const BIOSTAR_EVENTS: Readonly<Record<string, readonly number[]>> = {
  fingerprint: [4098, 4099, 4101, 4103, 4865, 4866],
  card: [4100, 4101, 4102, 4103],
  face: [4867, 4868, 4118, 4119],
  pin: [4097, 4102],
};

/** The T&A keys on the device: F1 in, F2 out, F3 break out, F4 break in. */
const TNA: Readonly<Record<string, string>> = {
  '1': 'in',
  '2': 'out',
  '3': 'break out',
  '4': 'break in',
};

const PAGE = 1000;

type Row = Record<string, unknown>;

const field = (value: unknown, key: string): unknown =>
  value !== null && typeof value === 'object' ? (value as Row)[key] : undefined;

export const codesFor = (events: readonly string[]): number[] => [
  ...new Set(events.flatMap((event) => BIOSTAR_EVENTS[event] ?? [])),
];

export class BioStarSource implements Source {
  public readonly wallClockDates = false;
  private session: string | undefined;

  public constructor(
    private readonly settings: WebSystemSettings,
    private readonly password: string,
    private readonly proxy?: string,
  ) {}

  private options(): { insecure: boolean; proxy?: string } {
    return {
      insecure: this.settings.trustServerCertificate && isPrivateHost(this.settings.address),
      ...(this.proxy === undefined ? {} : { proxy: this.proxy }),
    };
  }

  private async signIn(): Promise<string> {
    if (this.session !== undefined) return this.session;
    const base = this.settings.address.trim();
    if (base === '' || this.settings.user.trim() === '') throw new SourceError('web.missing');
    const answer = await requestJson('POST', joinUrl(base, 'api/login'), {
      ...this.options(),
      body: { User: { login_id: this.settings.user.trim(), password: this.password } },
    }).catch((error: unknown) => {
      throw new SourceError(
        'web.cannotConnect',
        error instanceof Error ? error.message : undefined,
      );
    });
    const session = answer.headers['bs-session-id'];
    if (answer.status !== 200 || typeof session !== 'string')
      throw new SourceError('web.signInRefused');
    this.session = session;
    return session;
  }

  private async post(path: string, body: unknown): Promise<unknown> {
    const session = await this.signIn();
    const answer = await requestJson('POST', joinUrl(this.settings.address.trim(), path), {
      ...this.options(),
      headers: { 'bs-session-id': session },
      body,
    }).catch((error: unknown) => {
      throw new SourceError(
        'web.cannotConnect',
        error instanceof Error ? error.message : undefined,
      );
    });
    if (answer.status === 401) {
      this.session = undefined;
      throw new SourceError('web.signInRefused');
    }
    if (answer.status !== 200) throw new SourceError('web.queryFailed', String(answer.status));
    return answer.json;
  }

  public async read(from: Date, until: Date): Promise<readonly RawReading[]> {
    const codes = codesFor(this.settings.events);
    if (codes.length === 0) throw new SourceError('biostar.noEvents');
    const out: RawReading[] = [];
    let after = from.toISOString();
    while (out.length < MAX_ROWS) {
      const json = await this.post('api/events/search', {
        Query: {
          limit: PAGE,
          conditions: [
            { column: 'datetime', operator: 3, values: [after, until.toISOString()] },
            { column: 'event_type_id.code', operator: 2, values: codes.map(String) },
          ],
          orders: [{ column: 'datetime', descending: false }],
        },
      });
      const rows = (field(field(json, 'EventCollection'), 'rows') ?? []) as Row[];
      for (const row of rows) {
        const user = row['user_id'];
        out.push({
          number: field(user, 'user_id'),
          time: row['datetime'],
          direction: TNA[String(row['tna_key'] ?? '')],
          device: field(row['device_id'], 'name') ?? field(row['device_id'], 'id'),
          name: field(user, 'name'),
        });
      }
      if (rows.length < PAGE) break;
      const last = String(rows.at(-1)?.['datetime'] ?? '');
      if (last === '' || last === after) break;
      // The next page starts at the last time read; a reading read twice keeps one reference.
      after = last;
    }
    return out;
  }

  public async users(): Promise<readonly DeviceUserRow[]> {
    const out: DeviceUserRow[] = [];
    for (let offset = 0; out.length < MAX_ROWS; offset += PAGE) {
      const session = await this.signIn();
      const answer = await requestJson(
        'GET',
        joinUrl(this.settings.address.trim(), 'api/users', {
          limit: String(PAGE),
          offset: String(offset),
        }),
        { ...this.options(), headers: { 'bs-session-id': session } },
      );
      if (answer.status !== 200) throw new SourceError('web.queryFailed', String(answer.status));
      const rows = (field(field(answer.json, 'UserCollection'), 'rows') ?? []) as Row[];
      out.push(...rows.map((row) => ({ number: row['user_id'], name: row['name'] })));
      if (rows.length < PAGE) break;
    }
    return out;
  }

  public async test(): Promise<SourceTest> {
    const rows = await this.read(new Date(Date.now() - 2 * 86_400_000), new Date());
    return { count: rows.length, latest: rows.slice(-3).reverse() };
  }

  public async close(): Promise<void> {
    this.session = undefined;
  }
}
