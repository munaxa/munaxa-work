import { describe, expect, it } from 'vitest';

import type { PayrollGroupView } from '../contracts/views.js';
import { ADMIN, configured } from './payroll-scenarios.js';
import { ask, attempt } from './payroll-test-harness.js';

/** "I can't edit a pay group" (owner test 20 Dec 2026): renaming keeps everything else. */
describe('renaming a pay group', () => {
  it('changes the name in both languages and nothing else', async () => {
    const configuration = await configured();
    const renamed = await configuration.harness.as(ADMIN, () =>
      attempt(configuration.harness, {
        commandName: 'payroll.amend-group',
        payrollGroupId: configuration.payrollGroupId,
        expectedVersion: 1,
        name: { en: 'Head office', ar: 'المكتب الرئيسي' },
      }),
    );
    expect(renamed.ok).toBe(true);
    const groups = await configuration.harness.as(ADMIN, () =>
      ask<{ readonly items: readonly PayrollGroupView[] }>(configuration.harness, {
        queryName: 'payroll.groups',
      }),
    );
    const group = groups.items.find((one) => one.payrollGroupId === configuration.payrollGroupId);
    expect(group?.name).toEqual({ en: 'Head office', ar: 'المكتب الرئيسي' });
    expect(group?.payFrequency).toBe('monthly');
    expect(group?.version).toBe(2);
  });

  it('refuses a stale version', async () => {
    const configuration = await configured();
    const refused = await configuration.harness.as(ADMIN, () =>
      attempt(configuration.harness, {
        commandName: 'payroll.amend-group',
        payrollGroupId: configuration.payrollGroupId,
        expectedVersion: 7,
        name: { en: 'Late', ar: 'متأخر' },
      }),
    );
    expect(refused.ok).toBe(false);
  });
});
