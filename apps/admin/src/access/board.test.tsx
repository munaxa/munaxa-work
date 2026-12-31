import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { translator } from '../shell/locale';

import { isExtra, shortRoleName, type Member, type WorkRole } from './api';
import { AccessFigures, isEmployee, matches, typeOf, unreadCount } from './board';
import { RolesTab } from './roles-tab';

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

  it('keeps a person whose roles went unread out of every count (review 13 Dec L-1)', () => {
    const people = [member('a'), member('b'), member('c')];
    expect(typeOf(held, member('c'))).toBe('unknown');
    expect(typeOf(held, member('b'))).toBe('outside');
    expect(matches('outside', held, member('c'))).toBe(false);
    expect(matches('employees', held, member('c'))).toBe(false);
    expect(unreadCount({ members: people, held })).toBe(1);
    const t = translator('en');
    const markup = renderToStaticMarkup(
      <AccessFigures t={t} language="en" members={people} total={3} held={held} catalogue={[]} />,
    );
    expect(markup).toMatch(/data-stat="outside"[^]*?<bdi><span>1<\/span><\/bdi>/u);
  });

  it('offers the role only to people read on this page, never to the reader (13 Dec L-2)', () => {
    const role: WorkRole = {
      key: 'work-payroll-approver',
      name: 'Munaxa Work - payroll approver',
      description: null,
      requiresMfa: true,
    };
    const people = [
      member('a', { displayName: { en: 'Amal' } }),
      member('b', { displayName: { en: 'Basel' } }),
      member('c', { displayName: { en: 'Carim' } }),
      member('d', { displayName: { en: 'Dana' } }),
    ];
    const withSelf = new Map([...held, ['d', []]]);
    const markup = renderToStaticMarkup(
      <RolesTab
        t={translator('en')}
        language="en"
        members={people}
        total={60}
        held={withSelf}
        catalogue={[role]}
        self="d"
        page={2}
        chosen={role.key}
        back="/access?tab=roles&page=2"
      />,
    );
    expect(markup).toContain('Who has it on this page (1)');
    expect(markup).toContain('could not be read');
    expect(markup).toContain('page=2');
    expect(markup).toContain('>Amal<');
    expect(markup).not.toContain('>Carim<');
    expect(markup).not.toContain('>Dana<');
  });
});
