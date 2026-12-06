import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Setting one clock-in rule for several people at once (owner ask 6 Dec 2026): one Attendance
 * command per ticked person, stopping at the first refusal.
 */

const jar = new Map<string, string>();

vi.mock('next/headers', () => ({
  cookies: () =>
    Promise.resolve({
      get: (name: string) => {
        const value = jar.get(name);
        return value === undefined ? undefined : { value };
      },
      set: () => undefined,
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

const { setSiteRule } = await import('./work-site-actions.js');
const { PLATFORM_SESSION_COOKIE } = await import('../shell/session-continuity.js');

const SITE = '01920000-0000-7000-8000-0000000051e1';
const A = '0190a000-0000-7000-8000-00000000e001';
const B = '0190a000-0000-7000-8000-00000000e002';
const C = '0190a000-0000-7000-8000-00000000e003';

const sent: { url: string; method: string; body: unknown }[] = [];

const answer = (statusFor: (url: string) => number): void => {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit) => {
      sent.push({
        url,
        method: init.method ?? 'GET',
        body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
      });
      return Promise.resolve(
        new Response('{}', {
          status: statusFor(url),
          headers: { 'content-type': 'application/json' },
        }),
      );
    }),
  );
};

const run = async (data: FormData): Promise<string> => {
  try {
    await setSiteRule(data);
  } catch (error) {
    if (error instanceof Redirected) return error.location;
    throw error;
  }
  throw new Error('the action did not redirect');
};

const ruleForm = (people: readonly string[], choice: string): FormData => {
  const data = new FormData();
  data.set('back', '/attendance/work-sites?lang=en');
  data.set('choice', choice);
  for (const id of people) data.append('employmentId', id);
  return data;
};

beforeEach(() => {
  jar.set(PLATFORM_SESSION_COOKIE, 'token');
});

afterEach(() => {
  vi.unstubAllGlobals();
  jar.clear();
  sent.length = 0;
});

describe('setting a clock-in rule for several people', () => {
  it('sends the same rule for every ticked person, once each', async () => {
    answer(() => 200);
    await run(ruleForm([A, B, A], `site:${SITE}`));

    expect(sent.map((one) => [one.method, one.url])).toEqual([
      ['PUT', `http://api.test/api/v1/attendance/work-sites/people/${A}`],
      ['PUT', `http://api.test/api/v1/attendance/work-sites/people/${B}`],
    ]);
    expect(sent[0]?.body).toEqual({ choice: 'site', siteId: SITE });
  });

  it('stops at the first refusal', async () => {
    answer((url) => (url.endsWith(B) ? 403 : 200));
    await run(ruleForm([A, B, C], 'remote'));

    expect(sent).toHaveLength(2);
  });

  it('sends nothing when nobody was ticked', async () => {
    answer(() => 200);
    await run(ruleForm([], 'remote'));

    expect(sent).toHaveLength(0);
  });
});
