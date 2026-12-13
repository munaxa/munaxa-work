import { describe, expect, it } from 'vitest';

import { isExtra, shortRoleName, type Member } from './api';
import { isEmployee, matches } from './board';

const member = (id: string, extra: Partial<Member> = {}): Member => ({
  id,
  status: 'active',
  ...extra,
});

describe('Users and roles (owner, 13 Dec 2026)', () => {
  const held = new Map([
    ['a', [{ key: 'work-employee' }, { key: 'work-extra-letters' }]],
    ['b', [{ key: 'work-payroll-approver' }]],
  ]);

  it('tells employees from outside people and finds extra permissions', () => {
    expect(isEmployee(held, member('a'))).toBe(true);
    expect(isEmployee(held, member('b'))).toBe(false);
    expect(matches('extra', held, member('a'))).toBe(true);
    expect(matches('extra', held, member('b'))).toBe(false);
    expect(matches('invited', held, member('c', { status: 'invited' }))).toBe(true);
  });

  it('names roles plainly', () => {
    expect(isExtra('work-extra-assets')).toBe(true);
    expect(
      shortRoleName({
        key: 'work-extra-letters',
        name: 'Munaxa Work - extra: issue letters',
        description: null,
        requiresMfa: false,
      }),
    ).toBe('Issue letters');
    expect(
      shortRoleName({
        key: 'work-hr-officer',
        name: 'Munaxa Work - HR officer',
        description: null,
        requiresMfa: true,
      }),
    ).toBe('HR officer');
  });
});
