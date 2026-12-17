import { describe, expect, it } from 'vitest';

import { CATEGORIES, placeholdersOf, PLACEHOLDERS } from './letter-text';
import { LETTER_TEMPLATES, swappedText, templateText } from './letter-templates';

describe('ready letter text per kind (owner, 17 Dec 2026)', () => {
  it('gives every kind its own text, and Other none', () => {
    for (const kind of CATEGORIES) expect(LETTER_TEMPLATES[kind]).toBeDefined();
    expect(templateText('salary', 'en')).toContain('{{ salary.monthly }}');
    expect(templateText('salary', 'en')).not.toBe(templateText('employment', 'en'));
    expect(templateText('embassy', 'ar')).toContain('السفارة');
    expect(templateText('other', 'en')).toBe('');
  });

  it('uses only placeholders the Letters API fills in', () => {
    for (const kind of CATEGORIES) {
      for (const language of ['en', 'ar'] as const) {
        for (const name of placeholdersOf(templateText(kind, language))) {
          expect(PLACEHOLDERS).toContain(name);
        }
      }
    }
  });

  it('swaps the text only while HR has not changed it', () => {
    const ready = templateText('employment', 'en');
    expect(swappedText(ready, 'employment', 'salary', 'en')).toBe(templateText('salary', 'en'));
    expect(swappedText('  ', 'employment', 'experience', 'en')).toBe(
      templateText('experience', 'en'),
    );
    expect(swappedText('HR wrote this', 'employment', 'salary', 'en')).toBe('HR wrote this');
  });
});
