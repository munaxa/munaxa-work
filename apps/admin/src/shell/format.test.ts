import { describe, expect, it } from 'vitest';

import { durationText, formatDate, formatDateTime } from './format';
import { translator } from './locale';

/**
 * M-2: values as people read them. "2400 min" was a stored figure; "5 days" is what an HR officer
 * says. Arabic counts take Arabic plural forms, and the sign of a negative balance stays in front.
 */
describe('durationText', () => {
  const en = translator('en');
  const ar = translator('ar');

  it('shows whole working days of eight hours', () => {
    expect(durationText(2400, en)).toBe('5 days');
    expect(durationText(480, en)).toBe('1 day');
    expect(durationText(0, en)).toBe('0 days');
  });

  it('shows a part day as hours and minutes, never as a fraction', () => {
    expect(durationText(3200, en)).toBe('6 days 5 hours 20 minutes');
    expect(durationText(240, en)).toBe('4 hours');
  });

  it('keeps the sign of a negative balance on the first part', () => {
    expect(durationText(-480, en)).toBe('-1 day');
    expect(durationText(-600, en)).toBe('-1 day 2 hours');
  });

  it('uses the Arabic plural forms', () => {
    expect(durationText(480, ar)).toBe('1 يوم');
    expect(durationText(960, ar)).toBe('2 يومان');
    expect(durationText(2400, ar)).toBe('5 أيام');
    expect(durationText(480 * 11, ar)).toBe('11 يومًا');
  });
});

describe('dates', () => {
  it('writes a civil date day, month, year in both languages, with western digits', () => {
    expect(formatDate('2026-11-29', 'en')).toBe('29/11/2026');
    expect(formatDate('2026-11-29', 'ar')).toContain('2026');
    expect(formatDate('2026-11-29', 'ar')).not.toMatch(/[٠-٩]/);
  });

  it('shows an instant in Amman time rather than as an ISO string', () => {
    const shown = formatDateTime('2026-11-29T21:05:44.585Z', 'en');

    expect(shown).not.toContain('T21:05');
    expect(shown).toContain('30/11/2026');
  });
});
