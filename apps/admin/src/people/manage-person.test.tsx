import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { translator } from '../shell/locale';

import { ManagePersonSection, loadManagedJobs, type ManagedJob } from './manage-person';

/** "Manage this person" on the person page (owner pick 10 Dec 2026). */

const BASE = 'http://127.0.0.1:3000/api/v1';
const PERSON = '0190a000-0000-7000-8000-00000000p001';
const OLD = '0190a000-0000-7000-8000-00000000e001';
const NEW = '0190a000-0000-7000-8000-00000000e002';
const MEMBER = '0190a000-0000-7000-8000-00000000m001';
const en = translator('en');
const unescaped = (markup: string): string => markup.replaceAll('&#x27;', "'");

const job = (employmentId: string, status: string, startDate: string, employmentNumber: string) =>
  ({
    employmentId,
    employmentNumber,
    personId: PERSON,
    personName: { en: 'Reem Odeh' },
    status,
    employmentTypeCode: 'full-time',
    originalHireDate: '2024-01-01',
    startDate,
    asOf: '2026-12-10T00:00:00.000Z',
    metadata: {},
    version: 1,
  }) as unknown as ManagedJob['job'];

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });

afterEach(() => {
  vi.unstubAllGlobals();
});

const render = (jobs: readonly ManagedJob[] | undefined, grants: readonly string[]): string =>
  unescaped(
    renderToStaticMarkup(
      <ManagePersonSection
        t={en}
        language="en"
        personId={PERSON}
        jobs={jobs}
        reader={{ tenantId: 't', membershipId: 'm', grants }}
        labelOf={(employmentId) =>
          employmentId === OLD ? 'Clerk · Finance' : 'Accountant · Finance'
        }
      />,
    ),
  );

describe('Manage this person', () => {
  it('lists each job by position and department, newest first, with how it signs in', async () => {
    vi.stubGlobal('fetch', (input: string) => {
      const [path] = input.slice(BASE.length).split('?');
      if (path === '/employments')
        return Promise.resolve(
          json({
            items: [
              job(OLD, 'ended', '2024-01-01', 'EMP-1'),
              job(NEW, 'active', '2026-12-01', 'EMP-2'),
            ],
          }),
        );
      if (path === `/identity/employments/${NEW}/login`)
        return Promise.resolve(
          json({
            employmentId: NEW,
            hasLogin: true,
            membershipId: MEMBER,
            email: 'reem@nour.example',
            displayName: 'Reem',
          }),
        );
      if (path === `/identity/employments/${OLD}/login`)
        return Promise.resolve(json({ employmentId: OLD, hasLogin: false }));
      return Promise.resolve(new Response('', { status: 404 }));
    });
    const reader = {
      tenantId: 't',
      membershipId: 'm',
      grants: ['identity.employee-login.manage'],
    } as never;

    const jobs = await loadManagedJobs(PERSON, reader);

    expect(jobs?.map(({ job: held }) => held.employmentNumber)).toEqual(['EMP-2', 'EMP-1']);
    const markup = render(jobs, ['employment.employment.manage']);
    expect(markup).toContain(en('admin.person.manage.title'));
    expect(markup).toContain('reem@nour.example');
    expect(markup).toContain(`/access/${MEMBER}?lang=en`);
    // A job is named by its position and department, never by its number (owner 22 Dec 2026).
    expect(markup).toContain('Clerk · Finance');
    expect(markup).not.toContain('EMP-1');
    expect(markup).toContain(en('admin.person.manage.noLogin'));
    // Nobody holds two jobs: no new job is offered while one is running.
    expect(markup).not.toContain(en('admin.person.manage.anotherJob'));
    expect(markup).not.toContain('/employment/new');
  });

  it('offers to hire again someone whose jobs all ended, only to somebody who gives jobs', () => {
    const ended = [{ job: job(OLD, 'ended', '2024-01-01', 'EMP-1'), login: undefined }];

    const hr = render(ended, ['employment.employment.manage']);
    expect(hr).toContain(en('admin.person.manage.rehire'));
    expect(hr).toContain(`/employment/new?personId=${PERSON}&amp;lang=en`);
    expect(hr).toContain(en('admin.person.manage.rehireHint'));

    expect(render(ended, [])).not.toContain(en('admin.person.manage.rehire'));
  });

  it('is not shown when the jobs cannot be read', () => {
    expect(render(undefined, ['employment.employment.manage'])).toBe('');
  });
});
