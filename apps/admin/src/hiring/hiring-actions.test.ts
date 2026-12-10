import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The hiring writes (owner, 10 Dec 2026: "Build hiring"): what each form sends to the Recruitment
 * API, in which order, and that a value outside a form's list never reaches it.
 */

const sent: { method: string; path: string; body: unknown }[] = [];
const replies = new Map<string, unknown>();
const reads = new Map<string, unknown>();

vi.mock('../shell/api-write', () => ({
  apiSend: (method: string, path: string, body?: unknown) => {
    sent.push({ method, path, body });
    return Promise.resolve({ kind: 'ok', value: replies.get(path) });
  },
}));
vi.mock('../shell/api-request', () => ({
  apiRead: (path: string) => Promise.resolve(reads.get(path)),
}));
vi.mock('../shell/form-result', () => ({
  finish: (_outcome: unknown, back: string, key: string, next?: string) =>
    Promise.resolve({ back, key, next }),
}));

const { addCandidate, hireCandidate, makeOffer } = await import('./application-actions');
const { advertiseRequisition, createRequisition } = await import('./requisition-actions');

const form = (entries: Record<string, string>): FormData => {
  const data = new FormData();
  for (const [name, value] of Object.entries(entries)) data.set(name, value);
  return data;
};

beforeEach(() => {
  sent.length = 0;
  replies.clear();
  reads.clear();
});

describe('a new job opening', () => {
  it('sends the job, department, people asked for and a reason from the list, then opens it', async () => {
    replies.set('/recruitment/requisitions', { requisitionId: 'r 1' });
    const result = await createRequisition(
      form({
        positionId: 'p',
        unitId: 'u',
        headcount: '2',
        reasonCode: 'drop table',
        requestedBy: 'e',
        back: '/recruitment?lang=en',
        lang: 'ar',
      }),
    );
    expect(sent).toEqual([
      {
        method: 'POST',
        path: '/recruitment/requisitions',
        body: {
          positionId: 'p',
          unitId: 'u',
          headcountRequested: 2,
          reasonCode: 'new-role',
          requestedByEmploymentId: 'e',
        },
      },
    ]);
    expect(result).toMatchObject({ next: '/recruitment/requisitions/r%201?lang=ar' });
  });

  it('advertises: the advert, then its publication at the version read, then the opening', async () => {
    replies.set('/recruitment/vacancies', { vacancyId: 'v1' });
    reads.set('/recruitment/requisitions/r1', {
      requisition: { requisitionId: 'r1', status: 'approved', version: 3 },
      vacancies: [{ vacancyId: 'v1', version: 1 }],
    });
    await advertiseRequisition(
      form({ requisitionId: 'r1', 'title.en': 'Driver', 'title.ar': 'سائق', back: '/b' }),
    );
    expect(sent.map((each) => [each.path, each.body])).toEqual([
      ['/recruitment/vacancies', { requisitionId: 'r1', title: { en: 'Driver', ar: 'سائق' } }],
      ['/recruitment/vacancies/v1/publication', { expectedVersion: 1 }],
      ['/recruitment/requisitions/r1/opening', { expectedVersion: 3 }],
    ]);
  });
});

describe('a candidate', () => {
  it('is added, then applied to the advert picked', async () => {
    replies.set('/recruitment/candidates', { candidateId: 'c1' });
    replies.set('/recruitment/applications', { applicationId: 'a1' });
    const result = await addCandidate(
      form({
        'name.en': 'Sami',
        'name.ar': 'سامي',
        email: 's@example.com',
        sourceCode: 'agency',
        vacancyId: 'v1',
        back: '/b',
        lang: 'en',
      }),
    );
    expect(sent.map((each) => each.path)).toEqual([
      '/recruitment/candidates',
      '/recruitment/applications',
    ]);
    expect(sent[1]?.body).toEqual({ candidateId: 'c1', vacancyId: 'v1', sourceCode: 'agency' });
    expect(result).toMatchObject({ next: '/recruitment/applications/a1?lang=en' });
  });

  it('gets an offer that goes straight for approval', async () => {
    replies.set('/recruitment/offers', { offerId: 'o1' });
    reads.set('/recruitment/applications/a1', { offers: [{ offerId: 'o1', version: 1 }] });
    await makeOffer(
      form({ applicationId: 'a1', startDate: '2027-01-03', employmentType: 'odd', back: '/b' }),
    );
    expect(sent.map((each) => [each.path, each.body])).toEqual([
      [
        '/recruitment/offers',
        {
          applicationId: 'a1',
          proposedStartDate: '2027-01-03',
          proposedEmploymentTypeCode: 'full-time',
        },
      ],
      ['/recruitment/offers/o1/submission', { expectedVersion: 1 }],
    ]);
  });

  it('is hired with an HR record number made for them, as New employee does', async () => {
    await hireCandidate(
      form({
        applicationId: 'a1',
        startDate: '2027-01-03',
        employmentType: 'part-time',
        expectedVersion: '6',
        back: '/b',
      }),
    );
    expect(sent[0]?.path).toBe('/recruitment/applications/a1/hire');
    expect(sent[0]?.body).toMatchObject({
      startDate: '2027-01-03',
      employmentTypeCode: 'part-time',
      expectedVersion: 6,
    });
    expect((sent[0]?.body as { personNumber: string }).personNumber).toMatch(
      /^P-\d{8}-[0-9A-F]{6}$/,
    );
  });
});
