/**
 * node --test tooling/testing-data
 *
 * Two-step sign-in for the loader (second-factor.mjs): RFC 6238 codes, setting up a factor only
 * with --mfa-enroll, answering an existing one with LOADER_TOTP_SECRET, never printing a key or a
 * recovery code, signing in again when Work's token expires, and --dry-run-first.
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { FAKE_TOKEN, startFakeWorkApi } from './fake-work-api.fixture.mjs';
import { ConfigurationError, accessToken, loadConfig, runLoader } from './load-synthetic.mjs';
import { base32Decode, totp, totpParameters } from './second-factor.mjs';
import { createWorkClient } from './work-client.mjs';

// RFC 6238 appendix B: the ASCII key "12345678901234567890".
const RFC_KEY = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const KEY = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
const PASSWORD = 'Synthetic-Password-Not-Real-9!';
const RECOVERY = 'RECOVERY-CODE-NOT-REAL-1';

describe('TOTP', () => {
  test('matches the RFC 6238 SHA-1 vectors', () => {
    const eight = { digits: 8, period: 30, algorithm: 'sha1' };
    assert.equal(totp(RFC_KEY, 59_000, eight), '94287082');
    assert.equal(totp(RFC_KEY, 1_111_111_109_000, eight), '07081804');
    assert.equal(totp(RFC_KEY, 2_000_000_000_000, eight), '69279037');
    assert.equal(totp(RFC_KEY, 59_000), '287082');
  });

  test('reads the parameters of an otpauth URI and refuses ones it does not know', () => {
    assert.deepEqual(
      totpParameters('otpauth://totp/Munaxa:x?secret=A&algorithm=SHA1&digits=6&period=30'),
      { period: 30, digits: 6, algorithm: 'sha1' },
    );
    assert.deepEqual(totpParameters(undefined), { period: 30, digits: 6, algorithm: 'sha1' });
    assert.throws(() => totpParameters('otpauth://totp/x?algorithm=MD5'));
    assert.throws(() => base32Decode('not base32!'), ConfigurationError);
  });
});

/**
 * A fake Identity: password sign-in for one account the MFA policy covers, its enrollment and
 * verify routes, each step accepted once (as Identity does).
 */
const fakeIdentity = ({ enrolled = undefined } = {}) => {
  const state = { secret: enrolled, used: new Set(), calls: [], sessions: 0 };
  const json = (status, body, cookies = []) =>
    new Response(JSON.stringify(body), {
      status,
      headers: [['content-type', 'application/json'], ...cookies.map((c) => ['set-cookie', c])],
    });
  const accepts = (code, now) => {
    const step = Math.floor(now / 30_000);
    for (const drift of [-1, 0, 1]) {
      if (totp(state.secret, (step + drift) * 30_000) === code && !state.used.has(step + drift)) {
        state.used.add(step + drift);
        return true;
      }
    }
    return false;
  };
  const session = () => {
    state.sessions += 1;
    return [`__Host-mx_session=${FAKE_TOKEN}; Path=/; Secure; HttpOnly`];
  };
  const handle = async (path, init, now) => {
    const body = JSON.parse(init.body ?? '{}');
    const challenge = (init.headers.cookie ?? '').includes('__Host-mx_mfa=challenge-1');
    state.calls.push(path);
    if (path === '/api/auth/login') {
      if (body.password !== PASSWORD) return json(401, { code: 'AUTH_INVALID_CREDENTIALS' });
      const cookie = ['__Host-mx_mfa=challenge-1; Path=/; Secure; HttpOnly; SameSite=Strict'];
      return state.secret === undefined
        ? json(401, { code: 'AUTH_MFA_ENROLLMENT_REQUIRED' }, cookie)
        : json(401, { code: 'AUTH_MFA_REQUIRED' }, cookie);
    }
    if (!challenge) return json(401, { code: 'AUTH_UNAUTHENTICATED' });
    if (path === '/api/auth/mfa/enrollment') {
      state.pending = KEY;
      return json(200, {
        secret: KEY,
        uri: `otpauth://totp/Munaxa:loader?secret=${KEY}&period=30`,
      });
    }
    if (path === '/api/auth/mfa/enrollment/confirm') {
      state.secret = state.pending;
      if (!accepts(body.code, now())) return json(401, { code: 'AUTH_MFA_INVALID' });
      return json(200, { ok: true, recoveryCodes: [RECOVERY], signedIn: true }, session());
    }
    if (path === '/api/auth/mfa/verify') {
      if (!accepts(body.code, now())) return json(401, { code: 'AUTH_MFA_INVALID' });
      return json(200, { ok: true }, session());
    }
    return json(404, {});
  };
  return { state, handle };
};

const ioFor = (identity, { work, clock = { now: 1_800_000_000_000 } } = {}) => {
  const lines = [];
  const secrets = [];
  const now = () => clock.now;
  return {
    lines,
    secrets,
    clock,
    io: {
      now,
      sleep: async (ms) => {
        clock.now += ms;
      },
      write: (line) => lines.push(line),
      secret: (value) => secrets.push(value),
      readFile: () => KEY,
      fileMode: () => 0o600,
      fetch: async (url, init = {}) => {
        const { pathname } = new URL(url);
        if (pathname.startsWith('/api/auth/')) return identity.handle(pathname, init, now);
        return work(url, init);
      },
    },
  };
};

const login = (argv = [], extra = {}) =>
  loadConfig(
    {
      WORK_BASE_URL: 'http://localhost:3000',
      LOADER_IDENTIFIER: 'loader@example.test',
      LOADER_PASSWORD: PASSWORD,
      ...extra,
    },
    argv,
  );

describe('a factor this run sets up (--mfa-enroll)', () => {
  test('without --mfa-enroll the loader stops before setting anything up', async () => {
    const identity = fakeIdentity();
    const { io } = ioFor(identity);
    await assert.rejects(accessToken(login(), io), (error) => {
      assert.ok(error instanceof ConfigurationError);
      assert.match(error.message, /--mfa-enroll/);
      return true;
    });
    assert.deepEqual(identity.state.calls, ['/api/auth/login']);
  });

  test('sets one up, signs in, and never prints the key or a recovery code', async () => {
    const identity = fakeIdentity();
    const { io, lines, secrets } = ioFor(identity);
    const token = await accessToken(login(['--mfa-enroll']), io);
    assert.equal(token, FAKE_TOKEN);
    assert.deepEqual(identity.state.calls, [
      '/api/auth/login',
      '/api/auth/mfa/enrollment',
      '/api/auth/mfa/enrollment/confirm',
    ]);
    assert.ok(secrets.includes(KEY), 'the key is registered for redaction');
    const printed = lines.join('\n');
    assert.ok(!printed.includes(KEY) && !printed.includes(RECOVERY));
    assert.match(printed, /mfa-reset/);
  });

  test('a later sign-in in the same run answers with that key, on a fresh time step', async () => {
    const identity = fakeIdentity();
    const { io, clock } = ioFor(identity);
    const memory = {};
    const config = login(['--mfa-enroll']);
    await accessToken(config, io, memory);
    const before = clock.now;
    // Same 30-second step: Identity would refuse the code it just accepted, so the loader waits.
    assert.equal(await accessToken(config, io, memory), FAKE_TOKEN);
    assert.ok(clock.now > before);
    assert.equal(identity.state.calls.at(-1), '/api/auth/mfa/verify');
    assert.equal(identity.state.sessions, 2);
  });
});

describe('review fixes', () => {
  test('M-1: --mfa-enroll is refused for an address not under .test', () => {
    for (const address of ['tamer@munaxa.com', 'a@example.test.evil.com', 'nobody']) {
      assert.throws(
        () => login(['--mfa-enroll'], { LOADER_IDENTIFIER: address }),
        /only for a synthetic loader account/,
        address,
      );
    }
    assert.doesNotThrow(() => login(['--mfa-enroll'], { LOADER_IDENTIFIER: 'x@sub.example.TEST' }));
  });

  test('L-2: a confirmation without a session says the factor needs a reset', async () => {
    const identity = fakeIdentity();
    const handle = identity.handle;
    identity.handle = async (path, init, now) => {
      const answer = await handle(path, init, now);
      if (path !== '/api/auth/mfa/enrollment/confirm') return answer;
      return new Response('{"ok":true,"signedIn":false}', { status: 200 });
    };
    const { io } = ioFor(identity);
    await assert.rejects(accessToken(login(['--mfa-enroll']), io), /mfa-reset/);
  });

  test('L-1: at most three sign-ins again per run, across --dry-run-first passes', async () => {
    const identity = fakeIdentity();
    const { io, lines } = ioFor(identity, {
      work: async () => new Response('{}', { status: 401 }),
    });
    await assert.rejects(runLoader(login(['--dry-run-first', '--mfa-enroll']), io), /401/);
    assert.equal(lines.filter((line) => line.includes('signing in again')).length, 3);
    assert.equal(identity.state.sessions, 4);
  });
});

describe('an existing factor', () => {
  test('is refused without a key, naming the operator reset', async () => {
    const identity = fakeIdentity({ enrolled: KEY });
    const { io } = ioFor(identity);
    await assert.rejects(accessToken(login(['--mfa-enroll']), io), (error) => {
      assert.ok(error instanceof ConfigurationError);
      assert.match(error.message, /mfa-reset/);
      return true;
    });
    assert.deepEqual(identity.state.calls, ['/api/auth/login']);
  });

  test('is answered with LOADER_TOTP_SECRET or an owner-only LOADER_TOTP_SECRET_FILE', async () => {
    for (const extra of [{ LOADER_TOTP_SECRET: KEY }, { LOADER_TOTP_SECRET_FILE: '/key' }]) {
      const identity = fakeIdentity({ enrolled: KEY });
      const { io, secrets } = ioFor(identity);
      assert.equal(await accessToken(login([], extra), io), FAKE_TOKEN);
      assert.ok(secrets.includes(KEY));
    }
  });

  test('a shared LOADER_TOTP_SECRET_FILE is refused', async () => {
    const identity = fakeIdentity({ enrolled: KEY });
    const { io } = ioFor(identity);
    io.fileMode = () => 0o644;
    await assert.rejects(
      accessToken(login([], { LOADER_TOTP_SECRET_FILE: '/key' }), io),
      /chmod 600/,
    );
  });
});

describe('the Work client', () => {
  const answers = (statuses) => {
    const seen = [];
    return {
      seen,
      fetch: async (_url, init) => {
        seen.push(init.headers.authorization);
        return new Response('{}', { status: statuses.shift() ?? 200 });
      },
    };
  };

  test('signs in again once when Work answers 401, then repeats the request', async () => {
    const work = answers([401, 200]);
    let renewed = 0;
    const client = createWorkClient({
      baseUrl: 'http://localhost:3000',
      token: 'old',
      fetch: work.fetch,
      renew: async () => {
        renewed += 1;
        return 'new';
      },
    });
    await client.get('/api/v1/x');
    assert.equal(renewed, 1);
    assert.deepEqual(work.seen, ['Bearer old', 'Bearer new']);
  });

  test('gives up after a few renewals, and never renews without a renewer', async () => {
    const always = answers(Array(10).fill(401));
    const client = createWorkClient({
      baseUrl: 'http://localhost:3000',
      token: 't',
      fetch: always.fetch,
      renew: async () => 't',
    });
    await assert.rejects(client.get('/api/v1/x'), /answered 401/);
    assert.equal(always.seen.length, 4);
    const once = answers([401]);
    const plain = createWorkClient({
      baseUrl: 'http://localhost:3000',
      token: 't',
      fetch: once.fetch,
    });
    await assert.rejects(plain.get('/api/v1/x'), /answered 401/);
    assert.equal(once.seen.length, 1);
  });
});

describe('--dry-run-first', () => {
  test('refuses --dry-run with it', () => {
    assert.throws(() => login(['--dry-run', '--dry-run-first']), ConfigurationError);
  });

  test('one sign-in (with a factor set up) serves a dry run, then the real load', async () => {
    const fake = await startFakeWorkApi();
    try {
      const identity = fakeIdentity();
      const { io, lines } = ioFor(identity, {
        work: (url, init) => globalThis.fetch(url.replace('http://localhost:3000', fake.url), init),
      });
      const summary = await runLoader(
        login(['--employees', '20', '--dry-run-first', '--mfa-enroll']),
        io,
      );
      assert.equal(identity.state.sessions, 1);
      const dry = lines.findIndex((line) => line.startsWith('Dry run:'));
      const done = lines.findIndex((line) => line.startsWith('Done:'));
      assert.ok(dry !== -1 && done > dry, lines.join('\n'));
      assert.ok(summary.created > 0);
      assert.equal(fake.count('people'), 20);
    } finally {
      await fake.close();
    }
  });
});
