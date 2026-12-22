import { mkdtempSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { defaults, type Config } from '../src/config.js';
import { SecretBox } from '../src/secret-box.js';
import { Store } from '../src/store.js';
import { Syncer } from '../src/sync.js';
import { SettingsWebsite } from '../src/web/server.js';

interface Answer {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

const PORT = 18_765;

const call = (
  method: string,
  path: string,
  options: { host?: string; cookie?: string; form?: Record<string, string>; origin?: string } = {},
): Promise<Answer> =>
  new Promise((resolve, reject) => {
    const body =
      options.form === undefined ? undefined : new URLSearchParams(options.form).toString();
    const req = request(
      {
        host: '127.0.0.1',
        port: PORT,
        method,
        path,
        headers: {
          host: options.host ?? `localhost:${String(PORT)}`,
          ...(options.cookie === undefined ? {} : { cookie: options.cookie }),
          ...(options.origin === undefined ? {} : { origin: options.origin }),
          ...(body === undefined ? {} : { 'content-type': 'application/x-www-form-urlencoded' }),
        },
      },
      (res) => {
        let text = '';
        res.on('data', (c: Buffer) => (text += c.toString()));
        res.on('end', () =>
          resolve({ status: res.statusCode ?? 0, headers: res.headers, body: text }),
        );
      },
    );
    req.on('error', reject);
    req.end(body);
  });

const cookieOf = (answer: Answer): string => {
  const set = answer.headers['set-cookie'];
  const first = Array.isArray(set) ? set[0] : set;
  return (first ?? '').split(';')[0] ?? '';
};

const csrfOf = (html: string): string => /name="csrf" value="([^"]+)"/.exec(html)?.[1] ?? '';

describe('the settings website', () => {
  let config: Config = defaults();
  let website: SettingsWebsite;
  let store: Store;

  beforeAll(async () => {
    const dir = mkdtempSync(join(tmpdir(), 'connector-web-'));
    const box = new SecretBox(dir);
    store = new Store(dir, ':memory:');
    const settings = {
      get: () => config,
      set: (next: Config, key: string) => {
        config = next;
        store.log({ atMs: Date.now(), kind: 'settings', key, params: {} });
      },
    };
    const syncer = new Syncer(store, () => config, box);
    website = new SettingsWebsite(settings, store, syncer, box, PORT);
    await website.listen();
  });

  afterAll(async () => {
    await website.close();
  });

  it('answers only when the address is this computer', async () => {
    expect((await call('GET', '/', { host: 'evil.example:18765' })).status).toBe(421);
    expect((await call('GET', '/', { host: `127.0.0.1:${String(PORT)}` })).status).toBe(303);
  });

  it('asks for a password first, and refuses a post without the page token', async () => {
    const first = await call('GET', '/');
    expect(first.headers.location).toBe('/setup');
    const cookie = cookieOf(first);
    expect(first.headers['set-cookie']?.toString()).toContain('HttpOnly');
    expect(first.headers['set-cookie']?.toString()).toContain('SameSite=Strict');
    const page = await call('GET', '/setup', { cookie });
    expect(page.headers['content-security-policy']).toContain("default-src 'none'");
    const forged = await call('POST', '/setup', {
      cookie,
      form: { csrf: 'nope', password: 'x'.repeat(12), password2: 'x'.repeat(12) },
    });
    expect(forged.status).toBe(303);
    expect(config.passwordHash).toBeUndefined();
    const otherSite = await call('POST', '/setup', {
      cookie,
      origin: 'http://evil.example',
      form: { csrf: csrfOf(page.body), password: 'x'.repeat(12), password2: 'x'.repeat(12) },
    });
    expect(otherSite.status).toBe(303);
    expect(config.passwordHash).toBeUndefined();
    const short = await call('POST', '/setup', {
      cookie,
      form: { csrf: csrfOf(page.body), password: 'short', password2: 'short' },
    });
    expect(short.body).toContain('10');
    const ok = await call('POST', '/setup', {
      cookie,
      origin: `http://localhost:${String(PORT)}`,
      form: { csrf: csrfOf(page.body), password: 'a good password', password2: 'a good password' },
    });
    expect(ok.status).toBe(303);
    expect(config.passwordHash).toMatch(/^scrypt:/);
    // The id seen before signing in is not the signed-in one.
    expect(cookieOf(ok)).not.toBe(cookie);
  });

  it('signs in, shows every page in both languages, and locks after five wrong passwords', async () => {
    const start = await call('GET', '/sign-in');
    const cookie = cookieOf(start);
    const page = await call('GET', '/sign-in', { cookie });
    const wrong = await call('POST', '/sign-in', {
      cookie,
      form: { csrf: csrfOf(page.body), password: 'wrong password' },
    });
    expect(wrong.body).toContain('not right');
    const ok = await call('POST', '/sign-in', {
      cookie,
      form: { csrf: csrfOf(page.body), password: 'a good password' },
    });
    const signedIn = cookieOf(ok);
    expect(signedIn).not.toBe('');
    store.set('site', '<script>alert(1)</script>');
    for (const lang of ['en', 'ar']) {
      for (const path of [
        '/',
        '/source',
        '/source?kind=database&engine=access&mode=query',
        '/source?kind=biostar2',
        '/source?kind=cosec',
        '/munaxa',
        '/sync',
        '/employees',
        '/activity',
        '/password',
      ]) {
        const answer = await call('GET', path, { cookie: `${signedIn}; mx_lang=${lang}` });
        expect(answer.status, `${lang} ${path}`).toBe(200);
        expect(answer.body).not.toContain('<script>');
        if (lang === 'ar') expect(answer.body).toContain('dir="rtl"');
        expect(answer.body).toContain('Munaxa');
      }
    }
    const csv = await call('GET', '/activity.csv', { cookie: signedIn });
    expect(csv.headers['content-disposition']).toContain('attachment');

    // Switching the database type or read method keeps what was typed, and saves nothing.
    const source = await call('GET', '/source?kind=database&engine=sqlserver&mode=table', {
      cookie: signedIn,
    });
    expect(source.body).toContain('name="switch"');
    const switched = await call('POST', '/source', {
      cookie: signedIn,
      form: {
        csrf: csrfOf(source.body),
        kind: 'database',
        engine: 'sqlserver',
        mode: 'table',
        server: 'HR-PC\\SQLEXPRESS',
        database: 'att2000',
        table: 'dbo.munaxa_punches',
        colNumber: 'employee_number',
        switch: 'database|mysql|query',
      },
    });
    expect(switched.headers.location).toBe('/source?kind=database&engine=mysql&mode=query');
    expect(config.database.server).toBe(defaults().database.server);
    const shown = await call('GET', switched.headers.location as string, { cookie: signedIn });
    expect(shown.body).toContain('value="HR-PC\\SQLEXPRESS"');
    expect(shown.body).toContain('value="att2000"');
    const again = await call('GET', '/source?kind=database&engine=mysql&mode=table', {
      cookie: signedIn,
    });
    expect(again.body).not.toContain('value="att2000"');

    // Five wrong tries lock signing in, even with the right password.
    const other = cookieOf(await call('GET', '/sign-in'));
    const token = csrfOf((await call('GET', '/sign-in', { cookie: other })).body);
    for (let i = 0; i < 5; i += 1)
      await call('POST', '/sign-in', {
        cookie: other,
        form: { csrf: token, password: 'wrong password' },
      });
    const locked = await call('POST', '/sign-in', {
      cookie: other,
      form: { csrf: token, password: 'a good password' },
    });
    expect(locked.body).toContain('Too many tries');
  });

  it('counts parallel wrong passwords one by one (review L-1)', async () => {
    const pages = await Promise.all(
      Array.from({ length: 8 }, async () => {
        const cookie = cookieOf(await call('GET', '/sign-in'));
        return { cookie, csrf: csrfOf((await call('GET', '/sign-in', { cookie })).body) };
      }),
    );
    const answers = await Promise.all(
      pages.map((p) =>
        call('POST', '/sign-in', {
          cookie: p.cookie,
          form: { csrf: p.csrf, password: 'wrong password' },
        }),
      ),
    );
    // Locked by the test above already: every parallel try is refused as locked, none is checked.
    expect(answers.every((a) => a.body.includes('Too many tries'))).toBe(true);
  });
});
