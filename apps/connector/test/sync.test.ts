import { mkdtempSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { defaults, type Config } from '../src/config.js';
import type { RawReading } from '../src/normalize.js';
import { SecretBox } from '../src/secret-box.js';
import type { Source } from '../src/sources/source.js';
import { Store } from '../src/store.js';
import { Syncer } from '../src/sync.js';

/** A stand-in for Work's connector API: 2023000004 is an employee, other numbers are not. */
const fakeWork = () => {
  const got: { path: string; key: string | undefined; body: Record<string, unknown> }[] = [];
  let down = false;
  /** Numbers HR ignored in Work (not employees). */
  const ignored = new Set<string>();
  const server: Server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c: Buffer) => (raw += c.toString()));
    req.on('end', () => {
      if (down) {
        res.destroy();
        return;
      }
      const body = JSON.parse(raw) as Record<string, unknown>;
      const key = req.headers['x-munaxa-connector-key'] as string | undefined;
      got.push({ path: req.url ?? '', key, body });
      if (key !== KEY) {
        res.writeHead(401).end('{}');
        return;
      }
      res.setHeader('content-type', 'application/json');
      if (req.url === '/api/v1/connector/hello') {
        res.end(JSON.stringify({ site: 'Amman head office', keyMadeAt: '2026-12-15T08:00:00Z' }));
      } else if (req.url === '/api/v1/connector/punches') {
        const punches = body['punches'] as { ref: string; number: string }[];
        res.end(
          JSON.stringify({
            results: punches.map((p) => ({
              ref: p.ref,
              result:
                p.number === '2023000004'
                  ? 'recorded'
                  : ignored.has(p.number)
                    ? 'ignored'
                    : 'unmatched',
            })),
          }),
        );
      } else {
        const numbers = body['numbers'] as { number: string }[];
        res.end(
          JSON.stringify({
            numbers: numbers.map((n) => ({
              number: n.number,
              matched: n.number === '2023000004',
              ...(ignored.has(n.number) ? { ignored: true } : {}),
            })),
          }),
        );
      }
    });
  });
  return { server, got, ignored, setDown: (value: boolean) => (down = value) };
};

const KEY = `mxk_${'A'.repeat(43)}_${'B'.repeat(43)}`;

const fakeSource = (rows: RawReading[]): Source => ({
  wallClockDates: true,
  read: async (from, until) =>
    rows.filter((r) => {
      const at = new Date(`${String(r.time).replace(' ', 'T')}Z`).getTime() - 3 * 3_600_000;
      return at >= from.getTime() && at < until.getTime();
    }),
  users: async () => [
    { number: '2023000004', name: 'Yazan' },
    { number: '99', name: 'Test' },
  ],
  test: async () => ({ latest: [] }),
  close: async () => undefined,
});

describe('a sync run', () => {
  let work: ReturnType<typeof fakeWork>;
  let config: Config;
  let store: Store;
  let box: SecretBox;
  const now = Date.parse('2026-12-15T07:00:00Z');

  beforeEach(async () => {
    work = fakeWork();
    await new Promise<void>((r) => work.server.listen(0, '127.0.0.1', () => r()));
    const dir = mkdtempSync(join(tmpdir(), 'connector-'));
    box = new SecretBox(dir);
    store = new Store(dir, ':memory:');
    const port = (work.server.address() as AddressInfo).port;
    const base = defaults();
    config = {
      ...base,
      munaxa: { ...base.munaxa, address: `http://127.0.0.1:${String(port)}`, key: box.seal(KEY) },
      sync: { ...base.sync, zone: 'Asia/Amman', startFrom: '2026-12-14' },
    };
  });

  afterEach(() => {
    work.server.close();
  });

  const rows: RawReading[] = [
    { number: '2023000004', time: '2026-12-15 08:01:00', direction: 'I', device: 'Gate' },
    { number: '99', time: '2026-12-15 08:02:00', direction: 'I', device: 'Gate' },
    { number: '2023000004', time: '2026-12-13 08:00:00', direction: 'I' },
  ];

  it('sends new punches once, keeps the unmatched, and says hello with counts', async () => {
    const syncer = new Syncer(
      store,
      () => config,
      box,
      () => now,
      () => fakeSource(rows),
    );
    const first = await syncer.runNow();
    expect(first).toMatchObject({ read: 2, added: 2, recorded: 1, unmatched: 1 });
    const sent = work.got.find((g) => g.path.endsWith('/punches'));
    expect(sent?.key).toBe(KEY);
    expect((sent?.body['punches'] as { at: string }[])[0]?.at).toBe('2026-12-15T08:01:00+03:00');
    const hello = work.got.find((g) => g.path.endsWith('/hello'));
    expect(hello?.body['summary']).toMatchObject({ sentToday: 1, waiting: 1, unmatched: 1 });
    expect(store.get('site')).toBe('Amman head office');

    // The same rows read again: nothing new; the unmatched one is offered again.
    const second = await syncer.runNow();
    expect(second).toMatchObject({ added: 0, recorded: 0, unmatched: 1 });
  });

  it('drops the punches of a number HR ignored in Work, and stops calling it a problem', async () => {
    const syncer = new Syncer(
      store,
      () => config,
      box,
      () => now,
      () => fakeSource(rows),
    );
    expect(await syncer.runNow()).toMatchObject({ recorded: 1, unmatched: 1, ignored: 0 });
    expect(store.countWaiting()).toBe(1);

    work.ignored.add('99');
    expect(await syncer.runNow()).toMatchObject({ unmatched: 0, ignored: 1 });
    expect(store.countWaiting()).toBe(0);
    expect(await syncer.runNow()).toMatchObject({ unmatched: 0, ignored: 0 });

    await syncer.checkEmployees();
    expect(store.users().map((u) => [u.number, u.matched, u.ignored === true])).toEqual([
      ['2023000004', true, false],
      ['99', false, true],
    ]);
  });

  it('drops an ignored number on the first run too', async () => {
    work.ignored.add('99');
    const syncer = new Syncer(
      store,
      () => config,
      box,
      () => now,
      () => fakeSource(rows),
    );
    await syncer.runNow();
    expect(store.countWaiting()).toBe(0);
  });

  it('keeps punches when Munaxa cannot be reached, and sends them later', async () => {
    work.setDown(true);
    const syncer = new Syncer(
      store,
      () => config,
      box,
      () => now,
      () => fakeSource(rows),
    );
    const down = await syncer.runNow();
    expect(down.problem).toBe('munaxa.unreachable');
    expect(store.countWaiting()).toBe(2);
    work.setDown(false);
    const back = await syncer.runNow();
    expect(back).toMatchObject({ recorded: 1, unmatched: 1 });
    expect(store.countWaiting()).toBe(1);
  });

  it('stops with a clear problem when the key is refused', async () => {
    config = { ...config, munaxa: { ...config.munaxa, key: box.seal(`mxk_${'C'.repeat(43)}_x`) } };
    const syncer = new Syncer(
      store,
      () => config,
      box,
      () => now,
      () => fakeSource(rows),
    );
    expect((await syncer.runNow()).problem).toBe('munaxa.keyRefused');
    expect(store.logs('problem', 5)[0]?.key).toBe('munaxa.keyRefused');
  });

  it('checks the employees on the devices', async () => {
    const syncer = new Syncer(
      store,
      () => config,
      box,
      () => now,
      () => fakeSource(rows),
    );
    expect(await syncer.checkEmployees()).toBe(2);
    expect(store.users().map((u) => [u.number, u.matched])).toEqual([
      ['99', false],
      ['2023000004', true],
    ]);
  });

  it('refuses plain http to anywhere but this computer', async () => {
    config = { ...config, munaxa: { ...config.munaxa, address: 'http://sync.example.com' } };
    const syncer = new Syncer(
      store,
      () => config,
      box,
      () => now,
      () => fakeSource(rows),
    );
    expect((await syncer.runNow()).problem).toBe('munaxa.httpsOnly');
  });
});
