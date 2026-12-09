import { describe, expect, it } from 'vitest';

import { generatedPersonNumber } from './person-writes';

describe('the person number "New employee" gives (owner test, 9 Dec 2026)', () => {
  it('is P-, the day and six letters or digits, in the shape People accepts', () => {
    const number = generatedPersonNumber(new Date('2026-12-09T10:00:00Z'));
    expect(number).toMatch(/^P-20261209-[0-9A-F]{6}$/);
  });

  it('differs between two people added the same day', () => {
    const day = new Date('2026-12-09T10:00:00Z');
    expect(generatedPersonNumber(day)).not.toBe(generatedPersonNumber(day));
  });
});
