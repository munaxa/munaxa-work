import { describe, expect, it } from 'vitest';

import { correctionFilters } from './search-filters.js';

/** The correction queue's filters from the address (owner test 16 Dec 2026: date range added). */
describe('correction filters', () => {
  it('passes the person, state, kind and both dates through', () => {
    expect(
      correctionFilters({
        employmentId: 'e-1',
        state: 'requested',
        kind: 'add_event',
        fromDate: '2026-12-01',
        toDate: '2026-12-16',
        page: '2',
      }),
    ).toEqual({
      employmentId: 'e-1',
      state: 'requested',
      kind: 'add_event',
      fromDate: '2026-12-01',
      toDate: '2026-12-16',
    });
  });

  it('drops a date that is not a calendar date rather than failing the list', () => {
    expect(
      correctionFilters({ fromDate: '2026-13-45', toDate: 'yesterday', state: 'applied' }),
    ).toEqual({ state: 'applied' });
    expect(correctionFilters({ fromDate: '2026-02-30' })).toEqual({});
  });
});
