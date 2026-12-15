import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { defaults } from '../src/config.js';
import { SecretBox } from '../src/secret-box.js';
import { munaxaForm, sourceForm, syncForm } from '../src/web/forms.js';

const box = new SecretBox(mkdtempSync(join(tmpdir(), 'connector-forms-')));
const KEY = `mxk_${'A'.repeat(43)}_${'B'.repeat(43)}`;

describe('settings forms', () => {
  it('keeps a saved password when the field is left empty, and seals a new one', () => {
    const base = { ...defaults(), database: { ...defaults().database, password: box.seal('old') } };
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
});
