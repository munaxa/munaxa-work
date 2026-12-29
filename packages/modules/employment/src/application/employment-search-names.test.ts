import { beforeEach, describe, expect, it } from 'vitest';

import type { PagedResult } from '@work/kernel';

import type { EmploymentView } from '../contracts/views.js';

import {
  TENANT_A,
  anEmployment,
  asTenant,
  ask,
  harnessFor,
  type Harness,
} from './employment-test-harness.js';

/**
 * A page of the workforce names its people in one read (owner test 29 Dec 2026: the search asked
 * People for each name in turn, and every list of employees took about a second on Testing).
 */
describe('naming a page of employments', () => {
  let harness: Harness;

  beforeEach(() => {
    harness = harnessFor(TENANT_A);
  });

  it('reads every name on the page at once', async () => {
    await asTenant(TENANT_A, async () => {
      await anEmployment(harness);
      await anEmployment(harness);
      await anEmployment(harness);
      const before = harness.people.manyReads;

      const page = await ask<PagedResult<EmploymentView>>(harness, {
        queryName: 'employment.search',
        page: 1,
        size: 100,
      });

      expect(page.ok).toBe(true);
      if (!page.ok) return;
      expect(page.value.items).toHaveLength(3);
      expect(page.value.items.every((item) => item.personName?.['ar'] === 'سارة العامري')).toBe(
        true,
      );
      expect(harness.people.manyReads - before).toBe(1);
    });
  });
});
