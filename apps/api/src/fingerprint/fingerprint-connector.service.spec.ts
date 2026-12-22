import { describe, expect, it } from 'vitest';
import {
  currentContext,
  isMachineContext,
  rejected,
  success,
  type Command,
  type Dispatcher,
  type Transaction,
  type UnitOfWork,
} from '@work/kernel';

import type { LicensingGate } from '../licensing/licensing.gate.js';

import { digestOf, newKey, parseKey } from './connector-key.js';
import type { NearbyEvent } from './fingerprint-store.js';
import type { ConnectorCaller } from './connector-answers.js';
import { FingerprintConnectorService } from './fingerprint-connector.service.js';

/**
 * The fingerprint connector's Work side (owner approved the design, 15 Dec 2026), with the
 * database and Attendance's command stood in for. What is asserted is who it runs as, what it
 * records, and what it answers for each reading.
 */

const TENANT = '0193b3a0-0000-7000-8000-00000000000a';
const KEY = '0193b3a0-0000-7000-8000-0000000000ff';
const JOB = '0193b3a0-0000-7000-8000-000000000123';

interface Harness {
  readonly service: FingerprintConnectorService;
  readonly sent: Command[];
  readonly unmatched: unknown[][];
  readonly contexts: string[];
  readonly key: string;
}

const harness = (options: {
  readonly revoked?: boolean;
  readonly nearby?: readonly NearbyEvent[];
  readonly refuse?: string;
  readonly ignored?: readonly string[];
}): Harness => {
  const made = newKey(TENANT, KEY);
  const sent: Command[] = [];
  const unmatched: unknown[][] = [];
  const contexts: string[] = [];
  const keyRows = (parameters: readonly unknown[]): readonly unknown[] =>
    options.revoked !== true && parameters[0] === TENANT && parameters[1] === KEY
      ? [
          {
            id: KEY,
            name: 'Amman head office',
            secret_digest: made.digest,
            revoked_at: null,
            created_at: new Date('2026-12-15T09:00:00Z'),
          },
        ]
      : [];
  const routes: readonly (readonly [
    string,
    (parameters: readonly unknown[]) => readonly unknown[],
  ])[] = [
    ['from attendance_connector_key', keyRows],
    [
      'regexp_replace',
      (parameters) =>
        parameters[1] === '2023000004'
          ? [{ id: JOB, employment_number: 'EMP-2023-000004', exact: false, current: true }]
          : [],
    ],
    ['from attendance_time_event e', () => options.nearby ?? []],
    [
      'ignored_at is not null',
      (parameters) =>
        ((parameters[2] as string[] | undefined) ?? [])
          .filter((number) => (options.ignored ?? []).includes(number))
          .map((number) => ({ device_number: number })),
    ],
  ];
  /** Answers a statement by what it reads; the unmatched list is only written. */
  const rowsFor = (statement: string, parameters: readonly unknown[]): readonly unknown[] => {
    if (statement.includes('insert into attendance_device_unmatched'))
      unmatched.push([...parameters]);
    return routes.find(([needle]) => statement.includes(needle))?.[1](parameters) ?? [];
  };
  const unitOfWork: UnitOfWork = {
    execute: <T>(work: (transaction: Transaction) => Promise<T>): Promise<T> => {
      const context = currentContext();
      if (context === undefined || !isMachineContext(context)) throw new Error('not a machine');
      contexts.push(`${context.tenantId}|${context.executionIdentity}`);
      const transaction: Transaction = {
        tenantId: context.tenantId,
        collect: () => undefined,
        execute: <R>(statement: string, parameters: readonly unknown[] = []) =>
          Promise.resolve(rowsFor(statement, parameters) as readonly R[]),
      };
      return work(transaction);
    },
  };
  const dispatcher = {
    send: (command: Command) => {
      sent.push(command);
      return Promise.resolve(
        options.refuse === undefined
          ? success({ alreadyRecorded: false })
          : rejected(options.refuse),
      );
    },
  } as unknown as Dispatcher;
  const licensing: Pick<LicensingGate, 'admit'> = { admit: () => Promise.resolve() };
  const service = new FingerprintConnectorService(unitOfWork, dispatcher, licensing);
  return { service, sent, unmatched, contexts, key: made.key };
};

const caller: ConnectorCaller = { tenantId: TENANT, keyId: KEY, site: 'Amman head office' };

describe('the fingerprint connector, on the Work side', () => {
  it('knows its own key, and nothing else', async () => {
    const { service, key } = harness({});
    const parsed = parseKey(key);

    await expect(service.authenticate(key)).resolves.toStrictEqual({
      ...caller,
      keyMadeAt: '2026-12-15T09:00:00.000Z',
    });
    await expect(service.authenticate('mxk_nonsense')).resolves.toBeUndefined();
    const forged = `${key.slice(0, 48)}${'A'.repeat(43)}`;
    expect(digestOf(parseKey(forged)?.secret ?? '')).not.toBe(digestOf(parsed?.secret ?? ''));
    await expect(service.authenticate(forged)).resolves.toBeUndefined();
  });

  it('refuses a revoked key', async () => {
    const { service, key } = harness({ revoked: true });
    await expect(service.authenticate(key)).resolves.toBeUndefined();
  });

  it('records a matched reading as a keyed device punch at its own time, as the key', async () => {
    const { service, sent, contexts } = harness({});
    const at = new Date('2026-12-15T05:13:00Z');

    const answers = await service.punches(caller, [
      { ref: 'r1', number: '2023000004', at, direction: 'in', device: 'Main gate' },
    ]);

    expect(answers).toStrictEqual([{ ref: 'r1', result: 'recorded' }]);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      commandName: 'attendance.record-event',
      employmentId: JOB,
      kind: 'clock_in',
      source: 'device',
      reportedAt: at,
      capturedOffline: true,
      keyedDevice: true,
      deviceReference: 'Main gate',
    });
    expect(new Set(contexts)).toStrictEqual(new Set([`${TENANT}|apikey:${KEY}`]));
  });

  it('keeps a reading that matches nobody off the record and on HR’s list', async () => {
    const { service, sent, unmatched } = harness({});
    const at = new Date('2026-12-15T05:13:00Z');

    const answers = await service.punches(caller, [
      { ref: 'a', number: '99', at, direction: 'in', nameOnDevice: 'Test user' },
      { ref: 'b', number: '99', at: new Date('2026-12-15T13:00:00Z'), direction: 'out' },
    ]);

    expect(answers).toStrictEqual([
      { ref: 'a', result: 'unmatched' },
      { ref: 'b', result: 'unmatched' },
    ]);
    expect(sent).toHaveLength(0);
    expect(unmatched).toHaveLength(1);
    expect(unmatched[0]?.slice(1, 4)).toStrictEqual([KEY, '99', 'Test user']);
    expect(unmatched[0]?.[5]).toBe(2);
  });

  it('answers ignored for a number HR ignored, so the connector can drop it', async () => {
    const { service, sent } = harness({ ignored: ['OWN7', '2023000004'] });
    const at = new Date('2026-12-15T05:13:00Z');

    const answers = await service.punches(caller, [
      { ref: 'a', number: 'OWN7', at, direction: 'in' },
      { ref: 'b', number: '99', at, direction: 'in' },
      { ref: 'c', number: '2023000004', at, direction: 'in' },
    ]);

    // An ignored number that matches an employee is still recorded: matching wins.
    expect(answers).toStrictEqual([
      { ref: 'a', result: 'ignored' },
      { ref: 'b', result: 'unmatched' },
      { ref: 'c', result: 'recorded' },
    ]);
    expect(sent).toHaveLength(1);
  });

  it('tells the Employees check which numbers HR ignored', async () => {
    const { service } = harness({ ignored: ['OWN7'] });
    const answers = await service.numbers(caller, [{ number: 'OWN7' }, { number: '99' }]);
    expect(answers).toStrictEqual([
      { number: 'OWN7', matched: false, ignored: true },
      { number: '99', matched: false },
    ]);
  });

  it('merges with the app’s punch and records nothing', async () => {
    const at = new Date('2026-12-15T05:13:00Z');
    const { service, sent } = harness({
      nearby: [
        {
          kind: 'clock_in',
          source: 'mobile',
          occurred_at: new Date('2026-12-15T05:11:00Z'),
          device_reference: null,
        },
      ],
    });

    const answers = await service.punches(caller, [
      { ref: 'r1', number: '2023000004', at, direction: 'in' },
    ]);

    expect(answers).toStrictEqual([{ ref: 'r1', result: 'merged' }]);
    expect(sent).toHaveLength(0);
  });

  it('says why Attendance refused a reading', async () => {
    const { service } = harness({ refuse: 'event_too_old' });
    const answers = await service.punches(caller, [
      { ref: 'r1', number: '2023000004', at: new Date('2026-01-01T05:00:00Z'), direction: 'in' },
    ]);
    expect(answers).toStrictEqual([
      { ref: 'r1', result: 'refused', reason: 'rejected:event_too_old' },
    ]);
  });
});
