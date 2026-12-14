import { describe, expect, it } from 'vitest';

import type { CompanyStructure } from './structure-data';
import { levelInUse, positionInUse, unitInUse } from './structure-delete';

/**
 * Delete in Company structure is offered only when nothing uses the item, and never when not every
 * employment could be read (review L-3, 14 Dec 2026).
 */

const unit = {
  node: { unit: { id: 'u1', unitTypeId: 'lvl', status: 'active', version: 1 }, children: [] },
  parentId: undefined,
  depth: 0,
};

const structureWith = (complete: boolean, people: readonly unknown[] = []): CompanyStructure =>
  ({
    units: [unit],
    unitTypes: [],
    legalEntities: [],
    positions: [],
    employments: people,
    employmentsComplete: complete,
    facts: new Map(),
  }) as unknown as CompanyStructure;

const position = { id: 'p1' } as unknown as Parameters<typeof positionInUse>[1];

describe('when Delete is offered in Company structure', () => {
  it('offers it for an empty department and an unused position when every employment was read', () => {
    expect(unitInUse(structureWith(true), unit as never)).toBe(false);
    expect(positionInUse(structureWith(true), position)).toBe(false);
  });

  it('counts everything as in use when the employments could not all be read', () => {
    expect(unitInUse(structureWith(false), unit as never)).toBe(true);
    expect(positionInUse(structureWith(false), position)).toBe(true);
  });

  it('counts a department with somebody in it, or a level a department has, as in use', () => {
    const someone = [{ assignment: { unitId: 'u1', positionId: 'p1' } }];
    expect(unitInUse(structureWith(true, someone), unit as never)).toBe(true);
    expect(positionInUse(structureWith(true, someone), position)).toBe(true);
    expect(levelInUse(structureWith(true), { id: 'lvl' } as never)).toBe(true);
  });
});
