import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * "Add employee login" and the invitation actions (munaxa-work#73), from the form to the request
 * the API receives and the message the person reads after the redirect.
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

const { addLogin, resendInvitation, resetTwoStep, stopEmploymentNumber, withdrawInvitation } =
  await import('./login-actions.js');
const { FLASH_COOKIE } = await import('../shell/form-result.js');
const { PLATFORM_SESSION_COOKIE } = await import('../shell/session-continuity.js');

const EMPLOYMENT = '0190a000-0000-7000-8000-00000000e001';
const MEMBER = '0190a000-0000-7000-8000-00000000m001';

interface Sent {
  readonly url: string;
  readonly method: string;
  readonly body: unknown;
}

const sent: Sent[] = [];

const answer = (status: number, body: unknown): void => {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit) => {
      sent.push({
        url,
        method: init.method ?? 'GET',
        body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
      });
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

const flash = (): { readonly message: string; readonly tone: string } =>
  JSON.parse(Buffer.from(written.get(FLASH_COOKIE) ?? '', 'base64url').toString('utf8')) as {
    message: string;
    tone: string;
  };

beforeEach(() => {
  jar.set(PLATFORM_SESSION_COOKIE, 'token');
});

afterEach(() => {
  vi.unstubAllGlobals();
  jar.clear();
  written.clear();
  sent.length = 0;
});

const back = `/employment/${EMPLOYMENT}?lang=ar`;

describe('adding an employee login', () => {
  it('sends the job, the address and the email language, then opens the member', async () => {
    answer(201, { membershipId: MEMBER, login: 'invited', created: true });

    const location = await run(
      addLogin,
      form({
        back,
        lang: 'ar',
        employmentId: EMPLOYMENT,
        email: 'sara@nour.example',
        displayName: 'Sara',
        locale: 'ar',
      }),
    );

    expect(sent[0]).toEqual({
      url: 'http://api.test/api/v1/identity/employee-logins',
      method: 'POST',
      body: {
        employmentId: EMPLOYMENT,
        email: 'sara@nour.example',
        locale: 'ar',
        displayName: 'Sara',
      },
    });
    expect(location.startsWith(`/access/${MEMBER}?lang=ar&r=`)).toBe(true);
    expect(flash()).toMatchObject({ tone: 'success', message: 'admin.result.login.invited' });
  });

  it('says plainly when the address already signs in here', async () => {
    answer(200, { membershipId: MEMBER, login: 'exists', created: false });

    await run(addLogin, form({ back, employmentId: EMPLOYMENT, email: 'sara@nour.example' }));

    expect(sent[0]?.body).toEqual({
      employmentId: EMPLOYMENT,
      email: 'sara@nour.example',
      locale: 'en',
    });
    expect(flash().message).toBe('admin.result.login.exists');
  });

  it.each([
    [409, 'work.login_unavailable', 'admin.problem.loginUnavailable'],
    [409, 'work.employment_has_login', 'admin.problem.employmentHasLogin'],
    [400, 'work.invalid_email', 'admin.problem.invalidEmail'],
    [429, 'work.invited_recently', 'admin.problem.invitedRecently'],
    [503, 'work.invitation_not_sent', 'admin.problem.invitationNotSent'],
    [403, 'work.mfa_required', 'admin.problem.mfaRequired'],
    [409, 'work.login_in_use_elsewhere', 'admin.problem.loginInUseElsewhere'],
    [429, 'work.login_daily_limit', 'admin.problem.loginDailyLimit'],
    [403, 'work.self_assignment_refused', 'admin.problem.selfAssignment'],
  ])('a %s %s stays on the job with its own sentence', async (status, code, key) => {
    answer(status, { status, code });

    const location = await run(
      addLogin,
      form({ back, employmentId: EMPLOYMENT, email: 'x@nour.example' }),
    );

    expect(location.startsWith(`/employment/${EMPLOYMENT}?lang=ar&r=`)).toBe(true);
    expect(flash()).toMatchObject({ tone: 'danger', message: key });
  });
});

describe('an invitation nobody has used', () => {
  it('is sent again', async () => {
    answer(200, { membershipId: MEMBER, invitation: 'sent' });

    await run(resendInvitation, form({ back: `/access/${MEMBER}`, membershipId: MEMBER }));

    expect(sent[0]).toMatchObject({
      url: `http://api.test/api/v1/identity/members/${MEMBER}/login-invitation`,
      method: 'POST',
    });
    expect(flash().message).toBe('admin.result.invitationSent');
  });

  it('is withdrawn', async () => {
    answer(200, { membershipId: MEMBER, invitation: 'withdrawn', rolesRemoved: [] });

    await run(withdrawInvitation, form({ back: `/access/${MEMBER}`, membershipId: MEMBER }));

    expect(sent[0]?.method).toBe('DELETE');
    expect(flash().message).toBe('admin.result.invitationWithdrawn');
  });

  it('undoes the employment number of a job login (owner pick 10 Dec 2026)', async () => {
    answer(200, { employmentId: EMPLOYMENT, employeeNumber: null, changed: true });

    await run(
      stopEmploymentNumber,
      form({ back: `/employment/${EMPLOYMENT}`, employmentId: EMPLOYMENT }),
    );

    expect(sent[0]?.method).toBe('DELETE');
    expect(sent[0]?.url).toContain(`/identity/employments/${EMPLOYMENT}/login/employee-number`);
    expect(flash().message).toBe('admin.result.employeeNumberRemoved');
  });

  it('says why a login with no email keeps its number', async () => {
    answer(409, { status: 409, code: 'work.employee_number_required' });

    await run(
      stopEmploymentNumber,
      form({ back: `/employment/${EMPLOYMENT}`, employmentId: EMPLOYMENT }),
    );

    expect(flash().message).toBe('admin.problem.employeeNumberRequired');
  });

  it('cannot be changed once the person chose a password', async () => {
    answer(409, { status: 409, code: 'work.login_in_use' });

    await run(resendInvitation, form({ back: `/access/${MEMBER}`, membershipId: MEMBER }));

    expect(flash().message).toBe('admin.problem.loginInUse');
  });
});

describe("resetting a member's lost two-step sign-in", () => {
  const back = `/access/${MEMBER}`;

  it('asks the API about this member and says it is done', async () => {
    answer(200, { membershipId: MEMBER, twoStep: 'reset', notified: true });

    await run(resetTwoStep, form({ back, membershipId: MEMBER }));

    expect(sent[0]).toMatchObject({
      url: `http://api.test/api/v1/identity/members/${MEMBER}/two-step-reset`,
      method: 'POST',
    });
    expect(flash()).toMatchObject({ tone: 'success', message: 'admin.result.twoStepReset' });
  });

  it('says when a second administrator must press it too', async () => {
    answer(200, { membershipId: MEMBER, twoStep: 'approval-needed', expiresAt: 'x' });

    await run(resetTwoStep, form({ back, membershipId: MEMBER }));

    expect(flash()).toMatchObject({
      tone: 'success',
      message: 'admin.result.twoStepResetPending',
    });
  });

  it.each([
    [403, 'work.two_step_reset_reauthenticate', 'admin.problem.reauthenticateReset'],
    [409, 'work.two_step_not_enrolled', 'admin.problem.twoStepNotEnrolled'],
    [403, 'work.two_step_self_reset', 'admin.problem.twoStepSelfReset'],
    [409, 'work.two_step_reset_elsewhere', 'admin.problem.twoStepElsewhere'],
    [429, 'work.two_step_reset_limit', 'admin.problem.twoStepLimit'],
    [503, 'work.two_step_reset_unavailable', 'admin.problem.twoStepUnavailable'],
  ])('a %s %s says why', async (status, code, key) => {
    answer(status, { status, code });

    await run(resetTwoStep, form({ back, membershipId: MEMBER }));

    expect(flash()).toMatchObject({ tone: 'danger', message: key });
  });
});
