import { describe, expect, it } from 'vitest';

import { Person } from './person.js';

const ORIGIN = {
  tenantId: '01920000-0000-7000-8000-0000000000aa',
  correlationId: '01920000-0000-7000-8000-0000000000bb',
  actor: 'user:tester',
};
const NOW = new Date('2026-12-22T09:00:00Z');

const reasonOf = (result: { ok: boolean }): string | undefined =>
  (result as unknown as { error?: { reason: string } }).error?.reason;

const person = (): Person => {
  const created = Person.create({ tenantId: ORIGIN.tenantId, personNumber: 'P-0001' }, ORIGIN, NOW);
  if (!created.ok) throw new Error('could not create');
  return created.value;
};

describe('the family facts asked at hiring', () => {
  it('records the mother, the spouse, the children and military service', () => {
    const one = person();
    const amended = one.amendDetails(
      {
        motherName: ' Mariam ',
        spouseName: 'Lina',
        children: [{ name: 'Omar', dateOfBirth: '2015-06-01' }, { name: 'Sara' }],
        militaryServiceCode: 'completed',
      },
      ORIGIN,
      NOW,
    );

    expect(amended.ok).toBe(true);
    expect(one.snapshot()).toMatchObject({
      motherName: 'Mariam',
      spouseName: 'Lina',
      children: [{ name: 'Omar', dateOfBirth: '2015-06-01' }, { name: 'Sara' }],
      militaryServiceCode: 'completed',
    });
  });

  it('empties a field given an empty text or an empty list, and leaves the others', () => {
    const one = person();
    one.amendDetails({ spouseName: 'Lina', children: [{ name: 'Omar' }] }, ORIGIN, NOW);
    one.amendDetails({ spouseName: '', children: [] }, ORIGIN, NOW);

    expect(one.snapshot().spouseName).toBeUndefined();
    expect(one.snapshot().children).toBeUndefined();
  });

  it('names the changed fields in the event and never their values', () => {
    const one = person();
    one.pullEvents();
    one.amendDetails({ motherName: 'Mariam', spouseName: '' }, ORIGIN, NOW);
    const payload = JSON.stringify(one.pullEvents()[0]?.payload);

    expect(payload).toContain('motherName');
    expect(payload).toContain('spouseName');
    expect(payload).not.toContain('Mariam');
  });

  it('refuses a child born tomorrow, more than twenty children and a malformed code', () => {
    expect(
      reasonOf(
        person().amendDetails(
          { children: [{ name: 'A', dateOfBirth: '2027-01-01' }] },
          ORIGIN,
          NOW,
        ),
      ),
    ).toBe('date_of_birth_in_the_future');
    expect(
      reasonOf(
        person().amendDetails(
          { children: Array.from({ length: 21 }, (_, index) => ({ name: `C${String(index)}` })) },
          ORIGIN,
          NOW,
        ),
      ),
    ).toBe('children_too_many');
    expect(reasonOf(person().amendDetails({ militaryServiceCode: 'no way' }, ORIGIN, NOW))).toBe(
      'code_malformed',
    );
    expect(reasonOf(person().amendDetails({ children: [{ name: '  ' }] }, ORIGIN, NOW))).toBe(
      'text_required',
    );
  });
});
