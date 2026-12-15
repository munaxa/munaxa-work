import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { defaults } from '../src/config.js';
import { SecretBox } from '../src/secret-box.js';
import { munaxaForm, sourceForm, syncForm } from '../src/web/forms.js';
import { judgeFolder } from '../src/folder-guard.js';
import { isLocalFile } from '../src/sources/access-source.js';
import { isPrivateHost } from '../src/sources/http-json.js';

const box = new SecretBox(mkdtempSync(join(tmpdir(), 'connector-forms-')));
const KEY = `mxk_${'A'.repeat(43)}_${'B'.repeat(43)}`;

describe('settings forms', () => {
  it('keeps a saved password when the field is left empty, and seals a new one', () => {
    const base = {
      ...defaults(),
      database: { ...defaults().database, server: 'HR-PC\\SQLEXPRESS', password: box.seal('old') },
    };
    const form = new URLSearchParams({
      kind: 'database',
      engine: 'sqlserver',
      mode: 'preset',
      server: 'HR-PC\\SQLEXPRESS',
      database: 'att',
      password: '',
    });
    const kept = sourceForm(form, base, box);
    expect(kept.ok && box.open(kept.config.database.password)).toBe('old');
    form.set('password', 'new');
    const changed = sourceForm(form, base, box);
    expect(changed.ok && changed.config.database.password.startsWith('enc:v1:')).toBe(true);
    expect(changed.ok && box.open(changed.config.database.password)).toBe('new');
  });

  it('refuses table and column names that could carry SQL', () => {
    const form = new URLSearchParams({
      kind: 'database',
      engine: 'mysql',
      mode: 'table',
      table: 'att; drop table x',
      colNumber: 'a',
      colTime: 'b',
    });
    expect(sourceForm(form, defaults(), box)).toEqual({ ok: false, key: 'database.badName' });
  });

  it('takes only https for Munaxa and a well-formed key', () => {
    expect(
      munaxaForm(
        new URLSearchParams({ address: 'http://sync.munaxa.com', key: KEY }),
        defaults(),
        box,
      ).ok,
    ).toBe(false);
    expect(
      munaxaForm(
        new URLSearchParams({ address: 'https://sync.munaxa.com', key: 'not a key' }),
        defaults(),
        box,
      ).ok,
    ).toBe(false);
    const ok = munaxaForm(
      new URLSearchParams({ address: 'https://sync.munaxa.com', key: KEY }),
      defaults(),
      box,
    );
    expect(ok.ok && box.open(ok.config.munaxa.key)).toBe(KEY);
  });

  it('takes only the offered intervals, a real zone and a free port', () => {
    const good = {
      everyMinutes: '10',
      keepDays: '14',
      port: '8765',
      startFrom: '2026-12-01',
      zone: 'Asia/Amman',
    };
    expect(syncForm(new URLSearchParams(good), defaults()).ok).toBe(true);
    expect(syncForm(new URLSearchParams({ ...good, everyMinutes: '2' }), defaults()).ok).toBe(
      false,
    );
    expect(syncForm(new URLSearchParams({ ...good, zone: 'Mars/Base' }), defaults()).ok).toBe(
      false,
    );
    expect(syncForm(new URLSearchParams({ ...good, port: '80' }), defaults()).ok).toBe(false);
  });

  it('asks for the secret again when the address changes (review M-3)', () => {
    const saved = munaxaForm(
      new URLSearchParams({ address: 'https://sync.munaxa.com', key: KEY }),
      defaults(),
      box,
    );
    if (!saved.ok) throw new Error('not saved');
    expect(
      munaxaForm(
        new URLSearchParams({ address: 'https://evil.example', key: '' }),
        saved.config,
        box,
      ),
    ).toEqual({
      ok: false,
      key: 'form.retypeSecret',
    });
    const db = {
      ...defaults(),
      database: { ...defaults().database, server: 'hr-pc', password: box.seal('pw') },
    };
    const moved = new URLSearchParams({
      kind: 'database',
      engine: 'sqlserver',
      mode: 'preset',
      server: 'evil.example',
      database: 'x',
    });
    expect(sourceForm(moved, db, box)).toEqual({ ok: false, key: 'form.retypeSecret' });
    const web = {
      ...defaults(),
      source: 'zkbio' as const,
      web: { ...defaults().web, address: 'http://10.0.0.5', password: box.seal('pw') },
    };
    expect(
      sourceForm(
        new URLSearchParams({ kind: 'zkbio', address: 'https://evil.example', user: 'u' }),
        web,
        box,
      ),
    ).toEqual({
      ok: false,
      key: 'form.retypeSecret',
    });
  });

  it('trusts an unchecked certificate only on the own network (review L-5)', () => {
    for (const ok of [
      'https://10.1.2.3',
      'https://192.168.1.20:8443',
      'https://biostar.local',
      'https://hr-pc',
      'https://[::1]',
    ]) {
      expect(isPrivateHost(ok), ok).toBe(true);
    }
    for (const bad of ['https://biostar.example.com', 'https://8.8.8.8', 'https://172.32.0.1']) {
      expect(isPrivateHost(bad), bad).toBe(false);
    }
    const form = new URLSearchParams({
      kind: 'biostar2',
      address: 'https://biostar.example.com',
      user: 'u',
      password: 'p',
      trust: '1',
    });
    expect(sourceForm(form, defaults(), box)).toEqual({ ok: false, key: 'web.trustPrivateOnly' });
  });

  it('opens Access files only on this computer (review M-1)', () => {
    expect(isLocalFile('C:\\Program Files (x86)\\Att2000\\att2000.mdb', 'win32')).toBe(true);
    expect(isLocalFile('\\\\host\\share\\x.mdb', 'win32')).toBe(false);
    expect(isLocalFile('\\\\?\\C:\\x.mdb', 'win32')).toBe(false);
    expect(isLocalFile('//host/share/x.mdb', 'win32')).toBe(false);
    expect(isLocalFile('relative.mdb', 'win32')).toBe(false);
  });

  it('refuses to run from a data folder others can change (review L-2)', () => {
    expect(judgeFolder(['owner|S-1-5-32-544', 'ace|S-1-5-18|Allow|FullControl'])).toBeUndefined();
    expect(judgeFolder(['owner|S-1-5-21-1-2-3-1001'])).toContain('owner');
    expect(
      judgeFolder(['owner|S-1-5-32-544', 'ace|S-1-5-32-545|Allow|Modify, Synchronize']),
    ).toContain('S-1-5-32-545');
    expect(
      judgeFolder(['owner|S-1-5-32-544', 'ace|S-1-5-32-545|Allow|ReadAndExecute, Synchronize']),
    ).toBeUndefined();
  });
});
