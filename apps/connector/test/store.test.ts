import { describe, expect, it } from 'vitest';

import { Store } from '../src/store.js';

const reading = (ref: string, atMs: number) => ({
  ref,
  number: '1',
  at: new Date(atMs).toISOString(),
  atMs,
  direction: 'in',
});

describe('the punch queue', () => {
  it('never queues a reading twice, nor one already answered', () => {
    const store = new Store('', ':memory:');
    expect(store.enqueue([reading('a', 1), reading('b', 2)], 0)).toBe(2);
    expect(store.enqueue([reading('a', 1)], 0)).toBe(0);
    store.finish('a', 'recorded', 0);
    expect(store.enqueue([reading('a', 1)], 0)).toBe(0);
    expect(store.waiting(10).map((r) => r.ref)).toEqual(['b']);
  });

  it('pages after a point, oldest first', () => {
    const store = new Store('', ':memory:');
    store.enqueue([reading('c', 3), reading('a', 1), reading('b', 1)], 0);
    expect(store.waiting(2).map((r) => r.ref)).toEqual(['a', 'b']);
    expect(store.waiting(2, { atMs: 1, ref: 'b' }).map((r) => r.ref)).toEqual(['c']);
  });

  it('drops what waited past the days kept', () => {
    const store = new Store('', ':memory:');
    store.enqueue([reading('old', 1)], 0);
    store.enqueue([reading('new', 2)], 29 * 86_400_000);
    expect(store.expire(31 * 86_400_000, 30)).toBe(1);
    expect(store.waiting(10).map((r) => r.ref)).toEqual(['new']);
  });
});
