import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** "New position" inside step 2 of New employee: add it, then return with it chosen. */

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

const { hireNewPosition } = await import('./position-actions.js');
const { positionCodeFrom } = await import('./position-code.js');
const { FLASH_COOKIE } = await import('../shell/form-result.js');
const { PLATFORM_SESSION_COOKIE } = await import('../shell/session-continuity.js');

const PERSON = '01a235d9-c3dc-7000-b7bf-742ff4649e4d';
const POSITION = '01a235d9-0000-7000-8000-0000000000dd';
const UNIT = '01a235d9-0000-7000-8000-000000000001';

const bodies: unknown[] = [];

const answers = (...replies: readonly (readonly [number, unknown])[]): void => {
  const queue = [...replies];
  vi.stubGlobal(
    'fetch',
    vi.fn((_url: string, init?: RequestInit) => {
      bodies.push(typeof init?.body === 'string' ? JSON.parse(init.body) : undefined);
      const [status, body] = queue.shift() ?? [200, {}];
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

const run = async (data: FormData): Promise<string> => {
  try {
    await hireNewPosition(data);
  } catch (error) {
    if (error instanceof Redirected) return error.location;
    throw error;
  }
  throw new Error('the action did not redirect');
};

const flashMessage = (): string =>
  (
    JSON.parse(Buffer.from(written.get(FLASH_COOKIE) ?? '', 'base64url').toString('utf8')) as {
      message: string;
    }
  ).message;

const back = `/people/hire?lang=en&step=job&personId=${PERSON}`;

beforeEach(() => {
  jar.set(PLATFORM_SESSION_COOKIE, 'token');
});

afterEach(() => {
  vi.unstubAllGlobals();
  jar.clear();
  written.clear();
  bodies.length = 0;
});

describe('a new position from the job step', () => {
  it('adds it and returns to the job with it chosen and the job form kept', async () => {
    answers([201, { positionId: POSITION }]);

    const location = await run(
      form({
        back,
        lang: 'en',
        personId: PERSON,
        'newPositionTitle.en': 'Sales Manager',
        'newPositionTitle.ar': 'مدير مبيعات',
        startDate: '2026-12-10',
        unitId: UNIT,
        startNow: 'on',
      }),
    );

    expect(bodies[0]).toMatchObject({
      code: 'SALES-MANAGER',
      title: { en: 'Sales Manager', ar: 'مدير مبيعات' },
    });
    const url = new URL(location, 'http://portal.invalid');
    expect(url.searchParams.get('step')).toBe('job');
    expect(url.searchParams.get('positionId')).toBe(POSITION);
    expect(url.searchParams.get('startDate')).toBe('2026-12-10');
    expect(url.searchParams.get('unitId')).toBe(UNIT);
    expect(url.searchParams.get('startNow')).toBe('on');
    expect(flashMessage()).toBe('admin.hire.positionAdded');
  });

  it('tries a second code when the one made from the title is taken', async () => {
    answers([409, { detail: 'taken' }], [201, { positionId: POSITION }]);

    const location = await run(
      form({
        back,
        lang: 'en',
        personId: PERSON,
        'newPositionTitle.en': 'Driver',
        'newPositionTitle.ar': 'سائق',
      }),
    );

    expect((bodies[1] as { code: string }).code).toMatch(/^DRIVER-[A-Z0-9]{1,4}$/);
    expect(location).toContain(`positionId=${POSITION}`);
  });

  it('asks for both titles before sending anything', async () => {
    answers();

    const location = await run(
      form({ back, lang: 'en', personId: PERSON, 'newPositionTitle.en': 'Driver' }),
    );

    expect(bodies).toEqual([]);
    expect(location.startsWith(`${back}&r=`)).toBe(true);
    expect(flashMessage()).toBe('admin.hire.positionTitleMissing');
  });
});

describe('a position code from its title', () => {
  it('keeps letters and digits and joins words with hyphens', () => {
    expect(positionCodeFrom('  Senior  Accountant (2) ')).toBe('SENIOR-ACCOUNTANT-2');
    expect(positionCodeFrom('محاسب')).toBe('POSITION');
  });
});
