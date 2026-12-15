import { describe, expect, it } from 'vitest';

import { digestOf, newKey, parseKey, secretMatches } from './connector-key.js';

/** The connection key (owner approved the connector design, 15 Dec 2026). */

const TENANT = '0193b3a0-0000-7000-8000-00000000000a';
const KEY = '0193b3a0-0000-7000-8000-0000000000ff';

describe('connection keys', () => {
  it('carries the company and the key, and keeps only a digest of the secret', () => {
    const made = newKey(TENANT, KEY);
    const parsed = parseKey(made.key);

    expect(made.key).toMatch(/^mxk_[A-Za-z0-9_-]{43}_[A-Za-z0-9_-]{43}$/);
    expect(parsed?.tenantId).toBe(TENANT);
    expect(parsed?.keyId).toBe(KEY);
    expect(made.digest).toBe(digestOf(parsed?.secret ?? ''));
    expect(made.digest).not.toContain(parsed?.secret ?? 'x');
    expect(made.hint).toBe(made.key.slice(-4));
  });

  it('makes a different secret every time', () => {
    expect(newKey(TENANT, KEY).key).not.toBe(newKey(TENANT, KEY).key);
  });

  it('accepts the right secret and refuses any other, in constant time', () => {
    const made = newKey(TENANT, KEY);
    const parsed = parseKey(made.key);
    const other = parseKey(newKey(TENANT, KEY).key);

    expect(secretMatches(parsed?.secret ?? '', made.digest)).toBe(true);
    expect(secretMatches(other?.secret ?? '', made.digest)).toBe(false);
    expect(secretMatches(parsed?.secret ?? '', 'short')).toBe(false);
  });

  it('refuses anything that is not a key, without throwing', () => {
    const made = newKey(TENANT, KEY).key;
    for (const bad of [
      undefined,
      42,
      '',
      'Bearer x',
      made.replace('mxk_', 'mxx_'),
      `${made}x`,
      made.slice(0, -1),
      `${made.slice(0, 47)}.${made.slice(48)}`,
      'x'.repeat(5000),
    ]) {
      expect(parseKey(bad)).toBeUndefined();
    }
  });

  it('ignores spaces around a pasted key', () => {
    const made = newKey(TENANT, KEY).key;
    expect(parseKey(`  ${made}\n`)?.keyId).toBe(KEY);
  });
});
