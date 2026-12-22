import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import memberRolesPage from '../app/access/[membershipId]/page';
import accessPage from '../app/access/page';
import personPage from '../app/people/[personId]/page';
import { translator } from '../shell/locale';

/**
 * Where "Add employee login" shows (munaxa-work#73): on the job, for somebody who gives employee
 * logins (`identity.employee-login.manage`, walkthrough F5), and the sign-in it made on the
 * member's page and in the members list.
 */

const BASE = 'http://127.0.0.1:3000/api/v1';
const MEMBER = '0190a000-0000-7000-8000-00000000m001';
const EMPLOYMENT = '0190a000-0000-7000-8000-00000000e001';
const en = translator('en');
const unescaped = (markup: string): string => markup.replaceAll('&#x27;', "'");

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });

const SIGN_IN = {
  membershipId: MEMBER,
  membershipStatus: 'active',
  email: 'sara@nour.example',
  displayName: 'Sara Haddad',
  emailVerified: false,
  invitationPending: true,
  accountStatus: 'active',
};

const EMPLOYMENT_VIEW = {
  employmentId: EMPLOYMENT,
  employmentNumber: 'EMP-1',
  personId: '0190a000-0000-7000-8000-00000000p001',
  personName: { en: 'Sara Haddad', ar: 'سارة حداد' },
  status: 'active',
  employmentTypeCode: 'full-time',
  originalHireDate: '2026-11-01',
  startDate: '2026-11-01',
  asOf: '2026-11-30T00:00:00.000Z',
  metadata: {},
  version: 1,
};

const PROFILE = {
  person: {
    personId: EMPLOYMENT_VIEW.personId,
    personNumber: 'P-1',
    legalName: EMPLOYMENT_VIEW.personName,
    status: 'active',
    asOf: EMPLOYMENT_VIEW.asOf,
    metadata: {},
    version: 1,
    sensitiveWithheld: false,
  },
  names: [],
  withheld: [],
};

/** Answers that never change: the person, their jobs (one employee page, 22 Dec 2026), roles. */
const FIXED_ANSWERS: Readonly<Record<string, unknown>> = {
  [`/people/${EMPLOYMENT_VIEW.personId}/profile`]: PROFILE,
  '/employments': { items: [EMPLOYMENT_VIEW] },
  [`/employments/${EMPLOYMENT}`]: {
    asOf: EMPLOYMENT_VIEW.asOf,
    employment: EMPLOYMENT_VIEW,
    assignments: [],
  },
  '/identity/work-roles': { roles: [] },
  [`/identity/members/${MEMBER}/work-roles`]: { membershipId: MEMBER, roles: [] },
};

const serve = (
  grants: readonly string[],
  login: unknown = undefined,
  signIn: Record<string, unknown> = SIGN_IN,
): void => {
  vi.stubGlobal('fetch', (input: string) => {
    const path = input.slice(BASE.length).split('?')[0] ?? '';
    if (path === `/identity/employments/${EMPLOYMENT}/login` && login !== undefined)
      return Promise.resolve(json(login));
    if (path === '/session/me')
      return Promise.resolve(json({ tenantId: 't', membershipId: 'm', grants }));
    if (path === '/identity/member-sign-ins') return Promise.resolve(json({ members: [signIn] }));
    if (path === '/identity/members')
      return Promise.resolve(json({ items: [{ id: MEMBER, status: 'active' }], total: 1 }));
    const fixed = FIXED_ANSWERS[path];
    if (fixed !== undefined) return Promise.resolve(json(fixed));
    return Promise.resolve(new Response('', { status: 404 }));
  });
};

const html = async (node: Promise<unknown>): Promise<string> =>
  unescaped(renderToStaticMarkup((await node) as ReactNode));

const memberPage = (): Promise<string> =>
  html(
    memberRolesPage({
      params: Promise.resolve({ membershipId: MEMBER }),
      searchParams: Promise.resolve({}),
    }),
  );

/** The job's login is on the More tab of the person's one page (owner 22 Dec 2026). */
const recordPage = (): Promise<string> =>
  html(
    personPage({
      params: Promise.resolve({ personId: EMPLOYMENT_VIEW.personId }),
      searchParams: Promise.resolve({ tab: 'more' }),
    }),
  );

afterEach(() => {
  vi.unstubAllGlobals();
});

const LOGINS = 'identity.employee-login.manage';

describe('the employee login on the job record', () => {
  it('is offered to somebody who gives employee logins, with the name filled in', async () => {
    serve([LOGINS]);

    const markup = await recordPage();

    expect(markup).toContain(en('admin.login.title'));
    expect(markup).toContain('name="email"');
    expect(markup).toContain('value="Sara Haddad"');
    expect(markup).toContain(`value="${EMPLOYMENT}"`);
    // Not every workplace has email: the person can be added by employment number (ADR-0083).
    expect(markup).toContain('name="noEmail"');
    expect(markup).toContain(en('admin.login.noEmailChoice'));
  });

  it('says who signs in when the job already has a login', async () => {
    serve([LOGINS, 'identity.membership.read'], {
      employmentId: EMPLOYMENT,
      hasLogin: true,
      ...SIGN_IN,
    });

    const markup = await recordPage();

    expect(markup).toContain(en('admin.login.signsInAs'));
    expect(markup).toContain('sara@nour.example');
    expect(markup).toContain(`/access/${MEMBER}?lang=en`);
    expect(markup).not.toContain('name="email"');
  });

  it('offers a member administrator the employment number, then Undo (owner pick 10 Dec 2026)', async () => {
    const withNumber = {
      employmentId: EMPLOYMENT,
      hasLogin: true,
      ...SIGN_IN,
      employeeNumber: 'EMP-1',
    };
    serve([LOGINS, 'identity.membership.read', 'identity.membership.manage'], withNumber);
    const numbered = await recordPage();
    expect(numbered).toContain(en('admin.login.stopNumber'));
    expect(numbered).not.toContain(en('admin.login.useNumber'));

    serve([LOGINS, 'identity.membership.read', 'identity.membership.manage'], {
      ...withNumber,
      employeeNumber: null,
    });
    expect(await recordPage()).toContain(en('admin.login.useNumber'));

    // No email: the number is the only sign-in name, so there is nothing to undo.
    serve([LOGINS, 'identity.membership.read', 'identity.membership.manage'], {
      ...withNumber,
      email: null,
    });
    expect(await recordPage()).not.toContain(en('admin.login.stopNumber'));

    // An HR officer gives logins but never numbers (review of F5, L-3).
    serve([LOGINS, 'identity.membership.read'], withNumber);
    expect(await recordPage()).not.toContain(en('admin.login.stopNumber'));
  });

  it('offers the form when the job has no login yet', async () => {
    serve([LOGINS], { employmentId: EMPLOYMENT, hasLogin: false });

    expect(await recordPage()).toContain('name="email"');
  });

  it('is not offered to anybody else, including a member administrator without the grant', async () => {
    serve(['employment.employment.read']);
    expect(await recordPage()).not.toContain(en('admin.login.title'));

    serve(['identity.membership.manage']);
    expect(await recordPage()).not.toContain(en('admin.login.title'));
  });
});

describe('an unused invitation on the member page', () => {
  it('shows the address with resend and withdraw', async () => {
    serve([LOGINS, 'identity.membership.read']);

    const markup = await memberPage();

    expect(markup).toContain('sara@nour.example');
    expect(markup).toContain(en('admin.login.state.pending'));
    expect(markup).toContain(en('admin.login.resend'));
    expect(markup).toContain(en('admin.login.withdraw'));
  });

  it('offers two-step reset only to a member administrator, never to an HR officer (F5)', async () => {
    const used = { ...SIGN_IN, emailVerified: true, invitationPending: false };
    serve([LOGINS, 'identity.membership.read'], undefined, used);
    expect(await memberPage()).not.toContain(en('admin.login.twoStep.reset'));

    serve([LOGINS, 'identity.membership.manage', 'identity.membership.read'], undefined, used);
    expect(await memberPage()).toContain(en('admin.login.twoStep.reset'));
  });

  it('shows the address but no buttons to a reader who cannot change it', async () => {
    serve(['identity.membership.read']);

    const markup = await memberPage();

    expect(markup).toContain('sara@nour.example');
    expect(markup).not.toContain(en('admin.login.resend'));
  });
});

describe('the members list', () => {
  it('shows each sign-in address, and the name Identity holds when there is no profile', async () => {
    serve(['identity.membership.manage']);

    const markup = await html(accessPage({ searchParams: Promise.resolve({}) }));

    expect(markup).toContain('sara@nour.example');
    expect(markup).toContain('Sara Haddad');
    expect(markup).toContain(en('admin.login.state.pending'));
  });
});

describe('a login with no email address (ADR-0083)', () => {
  const NUMBERED = { ...SIGN_IN, email: null, employeeNumber: 'EMP-1' };

  it('shows the employment number, a setup code button and withdraw to an administrator', async () => {
    serve([LOGINS, 'identity.membership.manage', 'identity.membership.read'], undefined, NUMBERED);

    const markup = await memberPage();

    expect(markup).toContain(en('admin.login.noEmail'));
    expect(markup).toContain('EMP-1');
    expect(markup).toContain(en('admin.login.state.setUpPending'));
    expect(markup).toContain(en('admin.login.setupCode.give'));
    expect(markup).toContain(en('admin.login.withdrawNumber'));
    // No email, so nothing to resend.
    expect(markup).not.toContain(en('admin.login.resend'));
  });

  it('offers an HR officer withdraw and a setup code (owner decision, 2 Dec), but no two-step reset', async () => {
    serve([LOGINS, 'identity.membership.read'], undefined, NUMBERED);

    const markup = await memberPage();

    expect(markup).toContain(en('admin.login.withdrawNumber'));
    expect(markup).toContain(en('admin.login.setupCode.give'));
    expect(markup).not.toContain(en('admin.login.twoStep.reset'));
  });

  it('offers a reader no setup code', async () => {
    serve(['identity.membership.read'], undefined, NUMBERED);

    const markup = await memberPage();

    expect(markup).toContain('EMP-1');
    expect(markup).not.toContain(en('admin.login.setupCode.give'));
  });
});

describe('a rehired person (owner pick 10 Dec 2026)', () => {
  const OLD = '0190a000-0000-7000-8000-00000000e0ff';
  const LINKER = [LOGINS, 'identity.membership.read', 'identity.employment-link.manage'];

  const serveRehire = (grants: readonly string[], oldLogin: Record<string, unknown>): void => {
    serve(grants, { employmentId: EMPLOYMENT, hasLogin: false });
    const inner = globalThis.fetch as (input: string) => Promise<Response>;
    vi.stubGlobal('fetch', (input: string) => {
      const [path, query = ''] = input.slice(BASE.length).split('?');
      if (path === '/employments' && query.includes('personId='))
        return Promise.resolve(
          json({
            items: [
              {
                ...EMPLOYMENT_VIEW,
                employmentId: OLD,
                employmentNumber: 'EMP-0',
                status: 'ended',
                endDate: '2026-06-30',
              },
              EMPLOYMENT_VIEW,
            ],
          }),
        );
      if (path === `/identity/employments/${OLD}/login`) return Promise.resolve(json(oldLogin));
      return inner(input);
    });
  };

  it("offers to move the old job's login here, instead of a new login", async () => {
    serveRehire(LINKER, {
      employmentId: OLD,
      hasLogin: true,
      ...SIGN_IN,
      membershipStatus: 'active',
    });

    const markup = await recordPage();

    expect(markup).toContain(en('admin.login.rehire.move'));
    expect(markup).toContain(`value="${OLD}"`);
    expect(markup).not.toContain('name="email"');
  });

  it('offers the new login form when the old login was ended, or to somebody who cannot link jobs', async () => {
    serveRehire(LINKER, {
      employmentId: OLD,
      hasLogin: true,
      ...SIGN_IN,
      membershipStatus: 'ended',
    });
    expect(await recordPage()).not.toContain(en('admin.login.rehire.move'));

    serveRehire([LOGINS, 'identity.membership.read'], {
      employmentId: OLD,
      hasLogin: true,
      ...SIGN_IN,
    });
    const markup = await recordPage();
    expect(markup).not.toContain(en('admin.login.rehire.move'));
    expect(markup).toContain('name="email"');
  });
});
