import { describe, expect, it } from 'vitest';

import { DESCRIPTION_LIMIT, Position } from './position.js';

/** The job description a company pastes on a position (owner, 22 Dec 2026). */

const origin = { tenantId: 'tenant', correlationId: 'correlation', actor: 'user:test' };
const now = new Date('2026-12-22T09:00:00Z');

const define = (description?: Record<string, string>) =>
  Position.define(
    {
      tenantId: 'tenant',
      code: 'accountant',
      title: { en: 'Accountant', ar: 'محاسب' },
      ...(description === undefined ? {} : { description }),
      effectiveFrom: now,
    },
    origin,
    now,
  );

const reasonOf = (result: { ok: boolean }): string | undefined =>
  (result as unknown as { error?: { reason: string } }).error?.reason;

describe('a position job description', () => {
  it('keeps one written in both languages as written', () => {
    const position = define({ en: 'Keeps the books.', ar: 'يمسك الدفاتر.' });

    expect(position.ok && position.value.snapshot().description).toEqual({
      en: 'Keeps the books.',
      ar: 'يمسك الدفاتر.',
    });
  });

  it('shows a description written in one language in both, instead of refusing it', () => {
    const position = define({ en: 'Keeps the books.\nPays suppliers.', ar: '' });

    expect(position.ok && position.value.snapshot().description).toEqual({
      en: 'Keeps the books.\nPays suppliers.',
      ar: 'Keeps the books.\nPays suppliers.',
    });
  });

  it('refuses an empty one and one past the limit', () => {
    expect(reasonOf(define({ en: ' ', ar: '' }))).toBe('description_empty');
    expect(reasonOf(define({ en: 'x'.repeat(DESCRIPTION_LIMIT + 1) }))).toBe(
      'description_too_long',
    );
  });

  it('is changed by a revision, like the title', () => {
    const position = define();
    if (!position.ok) throw new Error('not defined');
    const revised = position.value.revise(
      { description: { en: 'New text', ar: 'نص جديد' } },
      origin,
      now,
    );

    expect(revised.ok && revised.value.description).toEqual({ en: 'New text', ar: 'نص جديد' });
  });
});
