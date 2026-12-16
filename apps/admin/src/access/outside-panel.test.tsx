import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { translator } from '../shell/locale';

import type { MemberAccess } from './api';
import { OutsidePanel, isOutside } from './outside-panel';

/** An outside person's name and "Remove from company" (owner, 16 Dec 2026). */

const en = translator('en');
const ar = translator('ar');
const MEMBER = '0190a000-0000-7000-8000-0000000000r1';

const accessOf = (roles: readonly string[], extra: Partial<MemberAccess> = {}): MemberAccess => ({
  member: { id: MEMBER, status: 'active' },
  signIn: { membershipId: MEMBER, email: 'rana@nour.example', displayName: null },
  jobs: [],
  portals: [],
  catalogue: {
    kind: 'ok',
    value: {
      roles: [
        {
          key: 'work-payroll-approver',
          name: 'Payroll approver',
          description: null,
          requiresMfa: true,
        },
        {
          key: 'work-org-admin',
          name: 'Organisation administrator',
          description: null,
          requiresMfa: true,
        },
      ],
    },
  },
  held: {
    kind: 'ok',
    value: {
      membershipId: MEMBER,
      roles: roles.map((key) => ({ key, assignedAt: '2026-12-02T09:00:00.000Z' })),
    },
  },
  ...extra,
});

const render = (
  access: MemberAccess,
  options: { self?: boolean; lang?: 'en' | 'ar' } = {},
): string =>
  renderToStaticMarkup(
    <OutsidePanel
      t={options.lang === 'ar' ? ar : en}
      language={options.lang ?? 'en'}
      access={access}
      membershipId={MEMBER}
      title="Rana"
      back={`/access/${MEMBER}`}
      self={options.self ?? false}
      canName
      canRemove
    />,
  ).replaceAll('&#x27;', "'");

describe('an outside person', () => {
  it('is somebody with no employee role, no employee number and no job', () => {
    expect(isOutside(accessOf(['work-payroll-approver']))).toBe(true);
    expect(isOutside(accessOf(['work-employee']))).toBe(false);
    expect(
      isOutside(
        accessOf([], { jobs: [{ id: 'l', employmentId: 'e', isPrimary: true, status: 'linked' }] }),
      ),
    ).toBe(false);
    expect(
      isOutside(
        accessOf([], {
          signIn: { membershipId: MEMBER, email: null, employeeNumber: 'EMP-1', displayName: null },
        }),
      ),
    ).toBe(false);
  });

  it('can be given a name and removed, after a pop-up that names their roles and asks why', () => {
    const markup = render(accessOf(['work-payroll-approver']));
    expect(markup).toContain(en('admin.roles.outside.addName'));
    expect(markup).toContain(en('admin.roles.outside.removeButton'));
    expect(markup).toContain('Remove Rana from the company?');
    expect(markup).toContain('Payroll approver');
    expect(markup).toContain('name="reason"');
    expect(markup).toContain('name="displayName.en"');
    expect(markup).toContain('name="displayName.ar"');
  });

  it('offers no Remove for an administrator, and nothing on one’s own page or for an employee', () => {
    expect(render(accessOf(['work-org-admin']))).not.toContain(
      en('admin.roles.outside.removeButton'),
    );
    expect(render(accessOf(['work-org-admin']))).not.toContain(en('admin.roles.outside.addName'));
    expect(render(accessOf(['work-payroll-approver']), { self: true })).toBe('');
    expect(render(accessOf(['work-employee']))).toBe('');
  });

  it('speaks Arabic and keeps Munaxa in Latin letters', () => {
    const markup = render(accessOf(['work-payroll-approver']), { lang: 'ar' });
    expect(markup).toContain(ar('admin.roles.outside.removeButton'));
    expect(markup).toContain('Munaxa Work');
  });
});
