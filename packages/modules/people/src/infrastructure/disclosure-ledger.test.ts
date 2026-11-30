import type { Transaction } from '@work/kernel';
import { describe, expect, it } from 'vitest';

import { RecordingDisclosureLog } from '../application/people-test-harness.js';
import { LedgerDisclosureLog } from './disclosure-ledger.js';

/** The ledger writes the kind and the person in the read's own transaction, never the value. */
describe('LedgerDisclosureLog', () => {
  const disclosure = {
    tenantId: '0190a000-0000-7000-8000-0000000000t1',
    actor: 'user:0190a000-0000-7000-8000-0000000000aa',
    personId: '0190a000-0000-7000-8000-000000000001',
    identifierType: 'national-id',
    at: new Date('2026-11-29T20:00:00Z'),
  };

  it('inserts one ledger row in the given transaction and forwards to the log', async () => {
    const statements: { statement: string; parameters: readonly unknown[] }[] = [];
    const transaction = {
      tenantId: disclosure.tenantId,
      collect: () => undefined,
      execute: (statement: string, parameters: readonly unknown[] = []) => {
        statements.push({ statement, parameters });
        return Promise.resolve([]);
      },
    } as unknown as Transaction;
    const log = new RecordingDisclosureLog();

    await new LedgerDisclosureLog(log).recordDisclosure(disclosure, transaction);

    expect(statements).toHaveLength(1);
    expect(statements[0]?.statement).toMatch(/^insert into identifier_disclosure \(/);
    expect(statements[0]?.statement).toContain('identifier_type');
    expect(statements[0]?.statement).not.toMatch(/identifier_value|normalized/);
    expect(statements[0]?.parameters).toContain('national-id');
    expect(log.recorded).toEqual([
      { actor: disclosure.actor, personId: disclosure.personId, identifierType: 'national-id' },
    ]);
  });

  it('refuses to record outside a transaction rather than dropping the record', async () => {
    await expect(new LedgerDisclosureLog().recordDisclosure(disclosure)).rejects.toThrow(
      /inside the read/,
    );
  });
});
