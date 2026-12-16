import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import accessPage from '../app/access/page';
import memberRolesPage from '../app/access/[membershipId]/page';
import { refusalKey } from '../shell/form-result';
import { translator } from '../shell/locale';
import { navigationFor } from '../shell/navigation';

/**
 * Roles and access (C-1 follow-up): the members of a company, and one member's Munaxa Work roles.
 *
 * The API forwards each read to Identity (munaxa-work#67). A deployment where Identity's
 * organisation API is not set up answers 503 `work.role_administration_unavailable`, which must
 * read as "not available yet", never as a fault.
 */

const BASE = 'http://127.0.0.1:3000/api/v1';
const MEMBER = '0190a000-0000-7000-8000-0000000000m1';
const en = translator('en');
const unescaped = (markup: string): string => markup.replaceAll('&#x27;', "'");

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const DESCRIBED = {
  membership: { id: MEMBER, status: 'active', joinedAt: '2026-11-01T08:00:00.000Z' },
  profile: {
    displayName: { en: 'Sara Haddad', ar: 'سارة حداد' },
    jobTitle: { en: 'HR officer', ar: 'موظفة موارد بشرية' },
  },
};

const CATALOGUE = {
  roles: [
    { key: 'work.hr-admin', name: 'HR administrator', description: null, requiresMfa: true },
    { key: 'work.viewer', name: 'Viewer', description: 'Reads only', requiresMfa: false },
  ],
};

const HELD = {
  membershipId: MEMBER,
  identifier: 'sara@nour.example',
  status: 'active',
  roles: [{ key: 'work.viewer', assignedAt: '2026-11-20T09:00:00.000Z' }],
};

const UNAVAILABLE = { code: 'work.role_administration_unavailable', status: 503 };

const routed =
  (answers: readonly (readonly [string, () => Response])[]) =>
  (input: string): Promise<Response> => {
    const path = input.slice(BASE.length).split('?')[0] ?? '';
    const answer = answers.find(([route]) => route === path)?.[1];
    return Promise.resolve(answer === undefined ? new Response('', { status: 404 }) : answer());
  };

const listPage = async (): Promise<string> =>
  unescaped(
    renderToStaticMarkup((await accessPage({ searchParams: Promise.resolve({}) })) as ReactNode),
  );

const memberPage = async (lang?: string): Promise<string> =>
  unescaped(
    renderToStaticMarkup(
      (await memberRolesPage({
        params: Promise.resolve({ membershipId: MEMBER }),
        searchParams: Promise.resolve(lang === undefined ? {} : { lang }),
      })) as ReactNode,
    ),
  );

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the members list', () => {
  it('names each member from their profile and links to their roles', async () => {
    vi.stubGlobal(
      'fetch',
      routed([
        [
          '/identity/members',
          () => json({ items: [DESCRIBED.membership], total: 1, page: 1, pageSize: 25 }),
        ],
        [`/identity/members/${MEMBER}`, () => json(DESCRIBED)],
      ]),
    );

    const markup = await listPage();

    expect(markup).toContain('Sara Haddad');
    expect(markup).toContain('HR officer');
    expect(markup).toContain(`/access/${MEMBER}?lang=en`);
    expect(markup).toContain(en('admin.roles.memberStatus.active'));
  });

  it('leaves out somebody removed from the company (owner, 16 Dec 2026)', async () => {
    const gone = { id: '0190a000-0000-7000-8000-0000000000g1', status: 'ended' };
    vi.stubGlobal(
      'fetch',
      routed([
        [
          '/identity/members',
          () => json({ items: [DESCRIBED.membership, gone], total: 2, page: 1, pageSize: 25 }),
        ],
        [`/identity/members/${MEMBER}`, () => json(DESCRIBED)],
      ]),
    );

    const markup = await listPage();

    expect(markup).toContain('Sara Haddad');
    expect(markup).not.toContain(`/access/${gone.id}`);
  });

  it('still lists a member whose profile could not be read', async () => {
    vi.stubGlobal(
      'fetch',
      routed([['/identity/members', () => json({ items: [DESCRIBED.membership], total: 1 })]]),
    );

    expect(await listPage()).toContain(en('admin.roles.unnamed'));
  });

  it('explains a refusal instead of an empty table', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('', { status: 403 })));

    const markup = await listPage();

    expect(markup).toContain(en('admin.access.withheld.detail'));
    expect(markup).not.toContain(en('admin.roles.noMembers'));
  });
});

describe('one member’s roles', () => {
  it('offers Take away for a held role and Give for the others', async () => {
    vi.stubGlobal(
      'fetch',
      routed([
        [`/identity/members/${MEMBER}`, () => json(DESCRIBED)],
        ['/identity/work-roles', () => json(CATALOGUE)],
        [`/identity/members/${MEMBER}/work-roles`, () => json(HELD)],
      ]),
    );

    const markup = await memberPage();

    expect(markup).toContain('Sara Haddad');
    expect(markup).toContain('sara@nour.example');
    expect(markup).toContain('HR administrator');
    expect(markup).toContain(en('admin.roles.give'));
    expect(markup).toContain(en('admin.roles.take'));
    expect(markup).toContain(en('admin.roles.needsMfa'));
    expect(markup).toContain('20/11/2026');
  });

  it('lays the roles out by area with a switch each, and names them in Arabic', async () => {
    const catalogue = {
      roles: [
        {
          key: 'work-hr-officer',
          name: 'Munaxa Work - HR officer',
          description: 'Keeps HR records.',
          requiresMfa: true,
        },
        {
          key: 'work-employee',
          name: 'Munaxa Work - employee',
          description: 'Own records only.',
          requiresMfa: false,
        },
        {
          key: 'work-extra-letters',
          name: 'Munaxa Work - extra: issue letters',
          description: 'Letters.',
          requiresMfa: false,
        },
      ],
    };
    const held = {
      ...HELD,
      roles: [{ key: 'work-employee', assignedAt: '2026-11-20T09:00:00.000Z' }],
    };
    vi.stubGlobal(
      'fetch',
      routed([
        [`/identity/members/${MEMBER}`, () => json(DESCRIBED)],
        ['/identity/work-roles', () => json(catalogue)],
        [`/identity/members/${MEMBER}/work-roles`, () => json(held)],
      ]),
    );

    const english = await memberPage();
    expect(english).toContain(en('admin.roles.area.hr'));
    expect(english).toContain(en('admin.users.extras'));
    expect(english).toContain('aria-checked="true"');
    expect(english).toContain('aria-checked="false"');
    expect(english).toContain('Keeps HR records day to day and approves at the HR step.');

    const arabic = await memberPage('ar');
    expect(arabic).toContain('موظف الموارد البشرية');
    expect(arabic).toContain('إصدار الخطابات');
  });

  it('says role changes are not available yet when Identity is not set up for it', async () => {
    vi.stubGlobal(
      'fetch',
      routed([
        [`/identity/members/${MEMBER}`, () => json(DESCRIBED)],
        ['/identity/work-roles', () => json(UNAVAILABLE, 503)],
        [`/identity/members/${MEMBER}/work-roles`, () => json(UNAVAILABLE, 503)],
      ]),
    );

    const markup = await memberPage();

    expect(markup).toContain(en('admin.roles.notSetUpTitle'));
    expect(markup).not.toContain(en('admin.roles.give'));
    expect(markup).not.toContain(en('admin.access.unavailable.detail'));
  });

  it('opens right to left in Arabic', async () => {
    vi.stubGlobal(
      'fetch',
      routed([
        [`/identity/members/${MEMBER}`, () => json(DESCRIBED)],
        ['/identity/work-roles', () => json(CATALOGUE)],
        [`/identity/members/${MEMBER}/work-roles`, () => json(HELD)],
      ]),
    );

    const markup = await memberPage('ar');

    expect(markup).toContain('dir="rtl"');
    expect(markup).toContain('سارة حداد');
  });
});

describe('refusals from a role change', () => {
  it.each([
    ['work.self_assignment_refused', 403, 'admin.problem.selfAssignment'],
    ['work.segregation_of_duties', 409, 'admin.problem.segregation'],
    ['work.reauthentication_required', 403, 'admin.problem.reauthenticate'],
    ['work.member_not_active', 409, 'admin.problem.memberNotActive'],
    ['work.role_administration_unavailable', 503, 'admin.problem.rolesUnavailable'],
  ])('%s has its own sentence', (code, status, key) => {
    expect(refusalKey(status, code)).toBe(key);
    expect(en(key)).not.toBe(key);
  });

  it('falls back to the status for a code it does not know', () => {
    expect(refusalKey(403, 'work.something_new')).toBe(refusalKey(403, undefined));
  });
});

describe('the menu', () => {
  it('shows Roles and access only to a member administrator', () => {
    const keys = (grants: readonly string[]): string[] =>
      navigationFor(grants).flatMap((section) => section.destinations.map((entry) => entry.key));

    expect(keys(['identity.membership.manage'])).toContain('access');
    expect(keys(['people.person.read'])).not.toContain('access');
  });
});
