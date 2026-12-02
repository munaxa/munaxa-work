import { describe, expect, it } from 'vitest';

import { bilingual, defined, flag, optionalNumber, optionalText, segment } from './form-data';
import { problemKey, refusalKey, withFlash } from './form-result';

/**
 * The plumbing every form shares (C-2): reading a posted form, and what a refusal is called.
 *
 * H-3's distinction lives here for writes: an expired session and a missing permission are two
 * different messages, with two different remedies.
 */
const form = (entries: Record<string, string>): FormData => {
  const data = new FormData();
  for (const [name, value] of Object.entries(entries)) data.append(name, value);
  return data;
};

describe('reading a posted form', () => {
  it('treats a blank field as absent rather than as an empty value', () => {
    const posted = form({ note: '   ', code: ' HQ ' });

    expect(optionalText(posted, 'note')).toBeUndefined();
    expect(optionalText(posted, 'code')).toBe('HQ');
    expect(defined({ note: optionalText(posted, 'note'), code: 'HQ' })).toEqual({ code: 'HQ' });
  });

  it('reads numbers, ticks and both halves of a bilingual name', () => {
    const posted = form({
      days: '14',
      'name.en': 'Annual leave',
      'name.ar': 'إجازة سنوية',
      ok: 'on',
    });

    expect(optionalNumber(posted, 'days')).toBe(14);
    expect(optionalNumber(posted, 'missing')).toBeUndefined();
    expect(flag(posted, 'ok')).toBe(true);
    expect(flag(posted, 'missing')).toBe(false);
    expect(bilingual(posted, 'name')).toEqual({ en: 'Annual leave', ar: 'إجازة سنوية' });
  });

  it('escapes an identifier before it becomes part of a path', () => {
    expect(segment(form({ id: '../people' }), 'id')).toBe('..%2Fpeople');
  });
});

describe('what a refusal is called', () => {
  it('tells signed out apart from not permitted', () => {
    expect(problemKey(401)).toBe('admin.problem.signedOut');
    expect(problemKey(403)).toBe('admin.problem.forbidden');
    expect(problemKey(409)).toBe('admin.problem.conflict');
    expect(problemKey(422)).toBe('admin.problem.invalid');
    expect(problemKey(503)).toBe('admin.problem.unavailable');
  });

  it('calls a refused business rule refused, not a colleague’s edit', () => {
    expect(
      refusalKey(409, undefined, 'employment.rejection.reporting_line_would_close_a_loop'),
    ).toBe('admin.problem.refused');
    expect(refusalKey(409, undefined, 'Version 3 was expected.')).toBe('admin.problem.conflict');
    expect(refusalKey(409, undefined)).toBe('admin.problem.conflict');
  });

  it('only ever sends the person back inside this portal', () => {
    expect(withFlash('/people?lang=ar', 'abc')).toBe('/people?lang=ar&r=abc');
    expect(withFlash('https://evil.example/x', 'abc').startsWith('/')).toBe(true);
    expect(withFlash('//evil.example/x', 'abc').startsWith('//')).toBe(false);
  });
});
