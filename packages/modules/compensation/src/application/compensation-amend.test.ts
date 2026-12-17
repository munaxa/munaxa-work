import { describe, expect, it } from 'vitest';

import type { CompensationComponentView } from '../contracts/views.js';
import type { CompensationSetupChangeView } from '../contracts/setup-change-view.js';
import { harnessFor } from './compensation-test-harness.js';
import { ask, component, send, trySend } from './compensation-scenarios.js';

/**
 * "Change" on configured pay (owner test 17 Dec 2026: "in pay setup I can't edit the configured
 * data"): a pay item's name, treatment and proration, with the row version guarding a race.
 */

const componentsOf = async (
  harness: ReturnType<typeof harnessFor>,
): Promise<readonly CompensationComponentView[]> =>
  (
    await harness.as('user:hr', () =>
      ask<{ readonly items: readonly CompensationComponentView[] }>(harness, {
        queryName: 'compensation.components',
      }),
    )
  ).items;

describe('changing a pay item', () => {
  it('changes its name and treatment, and refuses a change made from an old read', async () => {
    const harness = harnessFor();
    const componentId = await harness.as('user:hr', () =>
      component(harness, 'site', 'allowance', { payrollTreatmentCode: 'jo.fixed_allowance' }),
    );
    const before = (await componentsOf(harness)).find((one) => one.componentId === componentId);
    if (before === undefined) throw new Error('No component');

    await harness.as('user:hr', () =>
      send(harness, {
        commandName: 'compensation.amend-component',
        componentId,
        expectedVersion: before.version,
        name: { en: 'Site allowance', ar: 'علاوة موقع' },
        payrollTreatmentCode: 'jo.site_allowance',
      }),
    );

    const after = (await componentsOf(harness)).find((one) => one.componentId === componentId);
    expect(after).toMatchObject({
      name: { en: 'Site allowance', ar: 'علاوة موقع' },
      payrollTreatmentCode: 'jo.site_allowance',
      code: 'site',
      kind: 'allowance',
      status: 'published',
    });

    const stale = await harness
      .as('user:hr', () =>
        trySend(harness, {
          commandName: 'compensation.amend-component',
          componentId,
          expectedVersion: before.version,
          name: { en: 'Again', ar: 'مرة أخرى' },
        }),
      )
      .catch((error: unknown) => ({ ok: false, error }));
    expect(stale.ok).toBe(false);

    // The old treatment stays visible in History (owner, 17 Dec 2026, review L-1).
    const history = await harness.as('user:hr', () =>
      ask<{ readonly items: readonly CompensationSetupChangeView[] }>(harness, {
        queryName: 'compensation.setup-changes',
      }),
    );
    expect(history.items).toHaveLength(1);
    expect(history.items[0]).toMatchObject({
      subjectKind: 'component',
      subjectId: componentId,
      previous: { payrollTreatmentCode: 'jo.fixed_allowance' },
      next: { payrollTreatmentCode: 'jo.site_allowance', name: { en: 'Site allowance' } },
      changedBy: 'user:hr',
    });
  });

  it('refuses a name in one language only', async () => {
    const harness = harnessFor();
    const componentId = await harness.as('user:hr', () =>
      component(harness, 'transport', 'allowance', {}),
    );
    const found = (await componentsOf(harness)).find((one) => one.componentId === componentId);
    const refused = await harness.as('user:hr', () =>
      trySend(harness, {
        commandName: 'compensation.amend-component',
        componentId,
        expectedVersion: found?.version ?? 1,
        name: { en: 'Transport', ar: '' },
      }),
    );
    expect(refused.ok).toBe(false);
  });
});
