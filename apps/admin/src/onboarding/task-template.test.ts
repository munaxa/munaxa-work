import { describe, expect, it } from 'vitest';

import { planCodeOf, taskBodyOf, taskCodeOf } from './task-template';

const form = (entries: Record<string, string>): FormData => {
  const data = new FormData();
  for (const [name, value] of Object.entries(entries)) data.set(name, value);
  return data;
};

describe('what the onboarding forms send', () => {
  it('makes a checklist code from its English name, with four letters so two never clash', () => {
    expect(planCodeOf('New office staff', 'abcd-ef')).toBe('new-office-staff-abcd');
    expect(planCodeOf('موظفون جدد', '1234')).toBe('checklist-1234');
  });

  it('numbers a task code that is already taken in the checklist', () => {
    expect(taskCodeOf('Sign contract', new Set())).toBe('sign-contract');
    expect(taskCodeOf('Sign contract', new Set(['sign-contract', 'sign-contract-2']))).toBe(
      'sign-contract-3',
    );
  });

  it('sends an HR task to the HR queue, and keeps choices and days inside their lists', () => {
    const body = taskBodyOf(
      form({
        'title.en': 'Laptop',
        'title.ar': 'حاسوب',
        kind: 'document',
        owner: 'hr',
        dueOffsetDays: '9999',
        required: 'no',
      }),
      new Set(['a']),
    );
    expect(body).toEqual({
      code: 'laptop',
      sequence: 20,
      title: { en: 'Laptop', ar: 'حاسوب' },
      kind: 'checklist',
      ownerKind: 'role',
      ownerRole: 'hr',
      required: false,
      dueAnchor: 'employment_start',
      dueOffsetDays: 365,
    });
  });

  it('gives the joiner or their manager no reference: the API works them out', () => {
    const body = taskBodyOf(
      form({ 'title.en': 'Read handbook', 'title.ar': 'x', owner: 'manager', dueOffsetDays: '-3' }),
      new Set(),
    );
    expect(body).toMatchObject({ ownerKind: 'manager', dueOffsetDays: -3, required: true });
    expect(body).not.toHaveProperty('ownerRole');
  });
});
