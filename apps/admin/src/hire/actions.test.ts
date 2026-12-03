import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * "New employee" in three steps (owner decision, 3 Dec 2026): each step sends the same requests the
 * separate screens send, and moves on to the next step carrying the records it made.
 */

const jar = new Map<string, string>();
const written = new Map<string, string>();

vi.mock('next/headers', () => ({
  cookies: () =>
    Promise.resolve({
      get: (name: string) => {
        const value = jar.get(name);
        return value === undefined ? undefined : { value };
      },
      set: (name: string, value: string) => {
        written.set(name, value);
      },
    }),
}));

class Redirected extends Error {
  public constructor(public readonly location: string) {
    super(location);
  }
}

vi.mock('next/navigation', () => ({
  redirect: (location: string): never => {
    throw new Redirected(location);
  },
}));

vi.mock('@work/config', () => ({
  loadPortalProcessEnvironment: (): { WORK_API_URL: string } => ({
    WORK_API_URL: 'http://api.test',
  }),
}));

const { hireFinish, hireJob, hirePerson } = await import('./actions.js');
const { FLASH_COOKIE } = await import('../shell/form-result.js');
const { PLATFORM_SESSION_COOKIE } = await import('../shell/session-continuity.js');

const PERSON = '01a235d9-c3dc-7000-b7bf-742ff4649e4d';
const JOB = '01a23ba3-0315-7000-81bf-3aa7162e6048';
const UNIT = '01a235d9-0000-7000-8000-000000000001';
const MANAGER = '01a235d9-c46c-7000-90bf-0318f6eb9146';
const MEMBER = '01a235d9-0000-7000-8000-0000000000aa';
const COMPONENT = '01a235d9-0000-7000-8000-0000000000cc';

interface Sent {
  readonly path: string;
  readonly method: string;
  readonly body: unknown;
}

const sent: Sent[] = [];

/** Answers by method and path; anything not listed answers 200 with an empty body. */
const routes = (answers: Readonly<Record<string, readonly [number, unknown]>>): void => {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const path = url.replace('http://api.test/api/v1', '');
      sent.push({
        path,
        method,
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      });
      const [status, body] = answers[`${method} ${path}`] ?? [200, {}];
      return Promise.resolve(
        new Response(JSON.stringify(body), {
          status,
          headers: { 'content-type': 'application/json' },
        }),
      );
    }),
  );
};

const form = (fields: Readonly<Record<string, string>>): FormData => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

const run = async (action: (data: FormData) => Promise<void>, data: FormData): Promise<string> => {
  try {
    await action(data);
  } catch (error) {
    if (error instanceof Redirected) return error.location;
    throw error;
  }
  throw new Error('the action did not redirect');
};

interface FlashRead {
  readonly message: string;
  readonly tone: string;
  readonly handover?: { readonly code: string };
}

const flash = (): FlashRead =>
  JSON.parse(
    Buffer.from(written.get(FLASH_COOKIE) ?? '', 'base64url').toString('utf8'),
  ) as FlashRead;

const posted = (path: string): Sent | undefined =>
  sent.find((one) => one.method !== 'GET' && one.path === path);

beforeEach(() => {
  jar.set(PLATFORM_SESSION_COOKIE, 'token');
});

afterEach(() => {
  vi.unstubAllGlobals();
  jar.clear();
  written.clear();
  sent.length = 0;
});

describe('step 1, personal details', () => {
  it('records the person and their details, then opens the job step for them', async () => {
    routes({ 'POST /people': [201, { personId: PERSON }] });

    const location = await run(
      hirePerson,
      form({
        back: '/people/hire?lang=en&step=person',
        lang: 'en',
        'legalName.en': 'Sara Haddad',
        'legalName.ar': 'سارة حداد',
        personNumber: 'E-1001',
        nationalId: '9991234567',
        issuingCountry: 'JO',
        nationality: 'JO',
        workEmail: 'sara@nour.example',
      }),
    );

    expect(posted('/people')?.body).toMatchObject({ personNumber: 'E-1001' });
    expect(posted(`/people/${PERSON}/nationalities`)?.body).toEqual({
      countryCode: 'JO',
      isPrimary: true,
    });
    expect(posted(`/people/${PERSON}/contacts`)?.body).toMatchObject({
      channel: 'email',
      value: 'sara@nour.example',
    });
    expect(location.startsWith(`/people/hire?lang=en&step=job&personId=${PERSON}&r=`)).toBe(true);
    expect(flash()).toMatchObject({ tone: 'success', message: 'admin.hire.saved.person' });
  });

  it('stays on step 1 when the person is refused', async () => {
    routes({ 'POST /people': [409, { detail: 'Possible duplicate.' }] });

    const location = await run(
      hirePerson,
      form({ back: '/people/hire?lang=ar&step=person', lang: 'ar', personNumber: 'E-1' }),
    );

    expect(location.startsWith('/people/hire?lang=ar&step=person&r=')).toBe(true);
    expect(flash().tone).toBe('danger');
  });
});

describe('step 2, the job', () => {
  it('creates, places, contracts, names the manager and starts the job, then opens step 3', async () => {
    routes({
      'POST /employments': [201, { employmentId: JOB }],
      [`GET /employments/${JOB}`]: [
        200,
        { employment: { status: 'draft', version: 3, personId: PERSON } },
      ],
      [`GET /people/${PERSON}`]: [200, { status: 'draft', version: 1 }],
    });

    const location = await run(
      hireJob,
      form({
        back: `/people/hire?lang=en&step=job&personId=${PERSON}`,
        lang: 'en',
        personId: PERSON,
        employmentTypeCode: 'full-time',
        startDate: '2026-12-03',
        contractTypeCode: 'indefinite',
        workingHoursPerWeek: '40',
        unitId: UNIT,
        managerEmploymentId: MANAGER,
        startNow: 'on',
      }),
    );

    expect(posted(`/employments/${JOB}/assignments`)?.body).toMatchObject({ unitId: UNIT });
    expect(posted(`/employments/${JOB}/contracts`)?.body).toMatchObject({
      workingHoursPerWeek: 40,
    });
    expect(posted(`/employments/${JOB}/manager`)?.body).toEqual({
      managerEmploymentId: MANAGER,
      effectiveFrom: '2026-12-03',
    });
    expect(posted(`/employments/${JOB}/status`)?.body).toEqual({
      status: 'active',
      expectedVersion: 3,
    });
    expect(posted(`/people/${PERSON}/status`)?.body).toEqual({
      status: 'active',
      expectedVersion: 1,
    });
    expect(
      location.startsWith(
        `/people/hire?lang=en&step=finish&personId=${PERSON}&employmentId=${JOB}&r=`,
      ),
    ).toBe(true);
  });

  it('leaves a job that starts later as it is', async () => {
    routes({ 'POST /employments': [201, { employmentId: JOB }] });

    await run(
      hireJob,
      form({
        back: '/people/hire',
        lang: 'en',
        personId: PERSON,
        employmentTypeCode: 'full-time',
        startDate: '2027-01-01',
      }),
    );

    expect(posted(`/employments/${JOB}/status`)).toBeUndefined();
  });

  it('goes on to step 3 when the job exists but its placement was refused', async () => {
    routes({
      'POST /employments': [201, { employmentId: JOB }],
      [`POST /employments/${JOB}/assignments`]: [422, { detail: 'No such unit.' }],
    });

    const location = await run(
      hireJob,
      form({
        back: '/people/hire',
        lang: 'en',
        personId: PERSON,
        employmentTypeCode: 'full-time',
        startDate: '2026-12-03',
        unitId: UNIT,
      }),
    );

    expect(location).toContain(`step=finish`);
    expect(flash().tone).toBe('danger');
  });
});

describe('step 3, pay and login', () => {
  const finishing = {
    back: `/people/hire?lang=en&step=finish&personId=${PERSON}&employmentId=${JOB}`,
    lang: 'en',
    personId: PERSON,
    employmentId: JOB,
  };

  it('records the salary and invites the employee by email, then shows the summary', async () => {
    routes({ 'POST /identity/employee-logins': [201, { membershipId: MEMBER, login: 'invited' }] });

    const location = await run(
      hireFinish,
      form({
        ...finishing,
        componentId: COMPONENT,
        currencyCode: 'JOD',
        amount: '1,250.500',
        salaryFrom: '2026-12-03',
        login: 'yes',
        email: 'sara@nour.example',
        locale: 'ar',
      }),
    );

    expect(posted('/compensation/recurring')?.body).toEqual({
      employmentId: JOB,
      componentId: COMPONENT,
      amount: { amountMinor: '1250500', currencyCode: 'JOD', currencyExponent: 3 },
      effectiveFrom: '2026-12-03',
    });
    expect(posted('/identity/employee-logins')?.body).toEqual({
      employmentId: JOB,
      email: 'sara@nour.example',
      locale: 'ar',
    });
    expect(location).toContain('step=done');
    expect(flash()).toMatchObject({ tone: 'success', message: 'admin.hire.saved.done' });
  });

  it('gives a setup code to an employee with no email and hands it over on the summary', async () => {
    routes({
      'POST /identity/employee-logins': [201, { membershipId: MEMBER, login: 'without-email' }],
      [`POST /identity/members/${MEMBER}/setup-code`]: [
        201,
        {
          code: '12345678',
          expiresAt: '2026-12-06T10:00:00Z',
          organisation: 'nour',
          employeeNumber: 'E-1001',
        },
      ],
    });

    const location = await run(
      hireFinish,
      form({ ...finishing, login: 'yes', noEmail: 'on', locale: 'ar' }),
    );

    expect(posted('/identity/employee-logins')?.body).toEqual({ employmentId: JOB, locale: 'ar' });
    expect(location).toContain('step=done');
    expect(flash().handover?.code).toBe('12345678');
  });

  it('sends nothing when both are left for later', async () => {
    routes({});

    const location = await run(hireFinish, form({ ...finishing, login: 'no' }));

    expect(sent.filter((one) => one.method !== 'GET')).toEqual([]);
    expect(location).toContain('step=done');
  });

  it('asks for an address, or for "no email", before sending anything', async () => {
    routes({});

    const location = await run(hireFinish, form({ ...finishing, login: 'yes' }));

    expect(sent).toEqual([]);
    expect(location).toContain('step=finish');
    expect(flash()).toMatchObject({ tone: 'danger', message: 'admin.problem.emailOrNoEmail' });
  });
});
