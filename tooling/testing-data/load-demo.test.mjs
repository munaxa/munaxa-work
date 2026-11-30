/**
 * node --test tooling/testing-data
 *
 * `--dataset demo` against the in-memory fake (fake-work-api.fixture.mjs): the demo company is
 * created once, a second run creates nothing, a dry run writes nothing, and the dataset is
 * internally consistent and carries no real contact data or identifiers.
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  COMPONENTS,
  DEMO_DATASET,
  DEPARTMENTS,
  LEAVE_REQUESTS,
  POSITIONS,
  ROSTER,
} from './demo-dataset.mjs';
import { FAKE_TOKEN, startFakeWorkApi } from './fake-work-api.fixture.mjs';
import { ConfigurationError, loadConfig, runLoader } from './load-synthetic.mjs';

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const writesIn = (requests) => requests.filter((request) => WRITE_METHODS.has(request.method));

const load = async (fake, argv = ['--dataset', 'demo']) => {
  const lines = [];
  const config = loadConfig({ WORK_BASE_URL: fake.url, LOADER_TOKEN_FILE: '/token' }, argv);
  const summary = await runLoader(config, {
    fetch: globalThis.fetch,
    write: (line) => lines.push(line),
    readFile: () => FAKE_TOKEN,
  });
  return { summary, lines };
};

const people = ROSTER.length;

describe('--dataset demo', () => {
  test('creates the demo company once; a second run creates nothing', async () => {
    const fake = await startFakeWorkApi();
    try {
      const first = await load(fake);
      assert.equal(fake.count('units'), 1 + DEPARTMENTS.length);
      assert.equal(fake.count('positions'), POSITIONS.length);
      assert.equal(fake.count('establishment'), POSITIONS.length);
      assert.equal(fake.count('leaveTypes'), 2);
      assert.equal(fake.count('leavePolicies'), 2);
      assert.equal(fake.count('components'), COMPONENTS.length);
      assert.equal(fake.count('deductions'), 0);
      assert.equal(fake.count('people'), people);
      assert.equal(fake.count('employments'), people);
      assert.equal(fake.count('entitlements'), people * 2);
      assert.equal(fake.count('recurring'), people * COMPONENTS.length);
      assert.equal(fake.count('statutoryProfiles'), people);
      assert.equal(fake.count('reportingLines'), people - 1);
      assert.equal(fake.count('leaveRequests'), LEAVE_REQUESTS.length);
      assert.equal(fake.count('periods'), 1);
      assert.equal(fake.count('calendars'), 1);
      assert.equal(fake.count('calendarDays'), 4);
      assert.equal(fake.count('contracts'), people);
      assert.equal(fake.count('statusChanges'), people);
      assert.match(first.lines.at(-1), /^Done: \d+ created, 0 already present\.$/);

      const after = fake.requests.length;
      const second = await load(fake);
      assert.equal(second.summary.created, 0, second.lines.join('\n'));
      // Only the schedule assignments are checked by a refused write (409), as in the synthetic set.
      const repeated = writesIn(fake.requests.slice(after));
      assert.equal(repeated.length, people);
      assert.equal(fake.count('leaveRequests'), LEAVE_REQUESTS.length);
      assert.equal(fake.count('reportingLines'), people - 1);
      assert.equal(fake.count('statusChanges'), people);
    } finally {
      await fake.close();
    }
  });

  test('sick leave is approved on submission; annual leave waits for a manager', async () => {
    const fake = await startFakeWorkApi();
    try {
      await load(fake);
      const submitted = fake.requests.filter((r) => r.path.endsWith('/submission'));
      assert.equal(submitted.length, LEAVE_REQUESTS.length);
      const sick = LEAVE_REQUESTS.filter((r) => r.leaveCode === 'demo-sick').length;
      const policies = fake.requests.filter(
        (r) => r.method === 'POST' && r.path === '/api/v1/leave/policies',
      );
      assert.deepEqual(
        policies.map((r) => [r.body.code, r.body.approvalsRequired]),
        [
          ['demo-annual-policy', 1],
          ['demo-sick-policy', 0],
        ],
      );
      // Fixed request dates stay loadable for a year after they pass (review M-1).
      assert.ok(policies.every((r) => r.body.limits?.maximumBackdateDays === 365));
      assert.ok(sick > 0 && sick < LEAVE_REQUESTS.length);
    } finally {
      await fake.close();
    }
  });

  test('a dry run writes nothing', async () => {
    const fake = await startFakeWorkApi();
    try {
      const { summary } = await load(fake, ['--dataset', 'demo', '--dry-run']);
      assert.equal(writesIn(fake.requests).length, 0);
      assert.ok(summary.planned > 0);
    } finally {
      await fake.close();
    }
  });

  test('refuses an unknown dataset and a changed headcount', () => {
    const env = { WORK_BASE_URL: 'http://localhost:3000', LOADER_TOKEN_FILE: '/token' };
    assert.throws(() => loadConfig(env, ['--dataset', 'real']), ConfigurationError);
    assert.throws(() => loadConfig(env, ['--dataset', 'demo', '--employees', '30']), RangeError);
  });

  test('is still refused for a production host', () => {
    const env = { WORK_BASE_URL: 'https://work.munaxa.com', LOADER_TOKEN_FILE: '/token' };
    assert.throws(() => loadConfig(env, ['--dataset', 'demo']));
  });
});

test('activation is effective now, never back-dated before the draft (F-3)', async () => {
  const fake = await startFakeWorkApi();
  try {
    await load(fake);
    const activations = fake.requests.filter(
      (r) => r.path.startsWith('/api/v1/employments/') && r.path.endsWith('/status'),
    );
    assert.equal(activations.length, people);
    assert.ok(activations.every((r) => r.body.status === 'active' && !('effectiveFrom' in r.body)));
  } finally {
    await fake.close();
  }
});

test('reuses a working week the tenant already keeps and adds no holidays to it', async () => {
  const fake = await startFakeWorkApi();
  try {
    await fetch(`${fake.url}/api/v1/organization/calendars`, {
      method: 'POST',
      headers: { authorization: `Bearer ${FAKE_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ code: 'head-office', workingDays: [1, 2, 3, 4, 5] }),
    });
    await load(fake);
    assert.equal(fake.count('calendars'), 1);
    assert.equal(fake.count('calendarDays'), 0);
  } finally {
    await fake.close();
  }
});

describe('the demo dataset', () => {
  test('every code is prefixed and every reference resolves', () => {
    const departments = new Set(DEPARTMENTS.map((d) => d.code));
    const positions = new Set(POSITIONS.map((p) => p.code));
    for (const position of POSITIONS) {
      assert.match(position.code, /^demo-/);
      assert.ok(departments.has(position.departmentCode));
    }
    const numbers = new Set(ROSTER.map((e) => e.personNumber));
    for (const employee of ROSTER) {
      assert.match(employee.personNumber, /^demo-p-\d{3}$/);
      assert.ok(positions.has(employee.positionCode));
      if (employee.managerNumber !== undefined) assert.ok(numbers.has(employee.managerNumber));
    }
    for (const request of LEAVE_REQUESTS) assert.ok(numbers.has(request.personNumber));
    assert.equal(ROSTER.filter((e) => e.managerNumber === undefined).length, 1);
  });

  test('nobody manages themselves and every chain ends at the general manager', () => {
    const byNumber = new Map(ROSTER.map((e) => [e.personNumber, e]));
    for (const employee of ROSTER) {
      const seen = new Set();
      let current = employee;
      while (current.managerNumber !== undefined) {
        assert.ok(!seen.has(current.personNumber), 'a reporting loop');
        seen.add(current.personNumber);
        current = byNumber.get(current.managerNumber);
      }
      assert.equal(current.positionKey, 'general-manager');
    }
  });

  test('no real contact data or identifiers', () => {
    for (const employee of ROSTER) {
      assert.match(employee.email, /^[a-z]+\.[a-z]+@example\.test$/);
      assert.deepEqual(
        Object.keys(employee).filter((key) => /national|identifier|passport|iban|phone/i.test(key)),
        [],
      );
    }
    assert.equal(new Set(ROSTER.map((e) => e.email)).size, ROSTER.length);
    assert.equal(new Set(ROSTER.map((e) => e.legalName.en)).size, ROSTER.length);
  });

  test('pay is in fils; treatment codes are ones Compensation accepts', () => {
    for (const employee of ROSTER) {
      for (const amount of Object.values(employee.pay)) assert.match(amount, /^[1-9]\d*000$/);
    }
    for (const { definition } of COMPONENTS) {
      assert.match(definition.payrollTreatmentCode, /^[a-z0-9][a-z0-9-]{0,62}[a-z0-9]$/);
    }
    assert.deepEqual(
      COMPONENTS.map((c) => c.definition.payrollTreatmentCode),
      ['basic', 'fixed-allowance', 'fixed-allowance'],
    );
  });

  test('annual leave follows Labour Law Art. 61 (21 days after five years)', () => {
    const [annual] = DEMO_DATASET.leave;
    const omar = ROSTER.find((e) => e.personNumber === 'demo-p-001'); // since 2016
    const dana = ROSTER.find((e) => e.personNumber === 'demo-p-004'); // since 2024
    assert.equal(annual.minutesFor(omar), 21 * 480);
    assert.equal(annual.minutesFor(dana), 14 * 480);
    const hala = ROSTER.find((e) => e.personNumber === 'demo-p-008'); // hired March 2026
    assert.equal(DEMO_DATASET.entitlementDate(hala), hala.startDate);
    assert.equal(DEMO_DATASET.entitlementDate(omar), '2026-01-01');
  });

  test('leave requests fall on working days (Sunday to Thursday) within this leave year', () => {
    for (const request of LEAVE_REQUESTS) {
      for (const date of [request.fromDate, request.toDate]) {
        const day = new Date(`${date}T00:00:00Z`).getUTCDay();
        assert.ok(day >= 0 && day <= 4, `${date} is a weekend day`);
        assert.ok(date.startsWith('2026-'));
      }
    }
  });
});

describe('rate limiting', () => {
  test('a 429 is waited out for the time the API names, then the request is sent again', async () => {
    const { createWorkClient } = await import('./work-client.mjs');
    let calls = 0;
    const waits = [];
    const fetch = async () => {
      calls += 1;
      return calls < 3
        ? new Response('{"status":429}', { status: 429, headers: { 'retry-after': '7' } })
        : new Response('{"ok":true}', { status: 200 });
    };
    const client = createWorkClient({
      baseUrl: 'http://localhost',
      token: 't',
      fetch,
      sleep: async (ms) => waits.push(ms),
    });
    assert.deepEqual(await client.post('/x', {}), { ok: true });
    assert.equal(calls, 3);
    assert.deepEqual(waits, [7000, 7000]);
  });

  test('gives up after the retries with the 429', async () => {
    const { ApiError, RATE_LIMIT_RETRIES, createWorkClient } = await import('./work-client.mjs');
    let calls = 0;
    const client = createWorkClient({
      baseUrl: 'http://localhost',
      token: 't',
      fetch: async () => {
        calls += 1;
        return new Response('{"detail":"Too many requests."}', { status: 429 });
      },
      sleep: async () => {},
    });
    await assert.rejects(
      client.get('/x'),
      (error) => error instanceof ApiError && error.status === 429,
    );
    assert.equal(calls, RATE_LIMIT_RETRIES + 1);
  });
});

test('refuses, before any write, a tenant that already holds the other dataset', async () => {
  const fake = await startFakeWorkApi();
  try {
    await load(fake, ['--dataset', 'demo']);
    const before = writesIn(fake.requests).length;
    await assert.rejects(load(fake, ['--employees', '20']), ConfigurationError);
    assert.equal(writesIn(fake.requests).length, before);
  } finally {
    await fake.close();
  }
});
