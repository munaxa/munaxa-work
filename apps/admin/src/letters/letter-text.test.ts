import { describe, expect, it } from 'vitest';

import { codeFrom, placeholdersOf, sourcesOf } from './letter-text';

/** HR's new-letter form: the stored code, the placeholders found in the text, and their sources. */
describe('a letter HR writes', () => {
  it('is stored under a code made from its English name', () => {
    expect(codeFrom('Employment certificate')).toBe('employment-certificate');
    expect(codeFrom('  Salary  (bank) ')).toBe('salary-bank');
    expect(codeFrom('شهادة')).toBe('letter');
  });

  it('declares every placeholder its two texts use, once, and nothing it does not', () => {
    const body =
      'Dear {{ person.fullName }} {{person.fullName}}\nنشهد بأن {{ person.fullNameAr }} {{ salary.monthly }}';
    expect(placeholdersOf(body)).toEqual([
      'person.fullName',
      'person.fullNameAr',
      'salary.monthly',
    ]);
    expect(placeholdersOf('No placeholders')).toEqual([]);
  });

  it('shows only the sources its placeholders read', () => {
    expect(sourcesOf(['person.fullName', 'employment.startDate', 'person.fullNameAr'])).toEqual([
      'person',
      'employment',
    ]);
    expect(sourcesOf(['secret.value'])).toEqual([]);
  });
});
