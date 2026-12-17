import { describe, expect, it } from 'vitest';

import { ruleStartFor } from './rule-start';

describe('when a new leave type starts', () => {
  it("starts on 1 January of this year, so existing staff get this year's days", () => {
    expect(ruleStartFor(new Date('2026-12-17T08:00:00Z'))).toBe('2026-01-01');
    expect(ruleStartFor(new Date('2027-01-01T00:00:00Z'))).toBe('2027-01-01');
  });
});
