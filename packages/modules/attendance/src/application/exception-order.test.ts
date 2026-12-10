import { describe, expect, it } from 'vitest';
import type { Transaction } from '@work/kernel';

import type { DayExceptionState } from '../domain/attendance-day-state.js';

import { InMemoryExceptionStore } from './in-memory-stores.js';

/**
 * The order of the exceptions list (owner test 10 Dec 2026: "no sort"): newest first by default,
 * oldest first, or the most serious first.
 */

const transaction = { tenantId: 't-1' } as Transaction;

const row = (id: string, attendanceDate: string, severity: string): DayExceptionState =>
  ({
    id,
    tenantId: 't-1',
    attendanceDayId: `d-${id}`,
    employmentId: 'e-1',
    attendanceDate,
    kind: 'late_arrival',
    severity,
    state: 'open',
    version: 1,
  }) as DayExceptionState;

const ids = async (store: InMemoryExceptionStore, order?: 'newest' | 'oldest' | 'severity') =>
  (
    await store.search(transaction, {
      limit: 10,
      offset: 0,
      ...(order === undefined ? {} : { order }),
    })
  ).items.map((each) => each.id);

describe('the exceptions list order', () => {
  it('is newest first, oldest first, or most serious first', async () => {
    const store = new InMemoryExceptionStore();
    await store.insert(transaction, row('a', '2026-12-01', 'warning'));
    await store.insert(transaction, row('b', '2026-12-03', 'information'));
    await store.insert(transaction, row('c', '2026-12-02', 'blocking'));

    expect(await ids(store)).toEqual(['b', 'c', 'a']);
    expect(await ids(store, 'oldest')).toEqual(['a', 'c', 'b']);
    expect(await ids(store, 'severity')).toEqual(['c', 'a', 'b']);
  });
});
