import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The Personal tab's saves (owner 22 Dec 2026): a new document number is recorded before the old
 * one is withdrawn, at the version People holds after the new one demoted it (review L-2).
 */

const sent: { method: string; path: string; body: unknown }[] = [];
let recordFails = false;

vi.mock('../shell/api-write', () => ({
  apiSend: (method: string, path: string, body: unknown) => {
    sent.push({ method, path, body });
    return Promise.resolve(
      recordFails && method === 'POST'
        ? { kind: 'failed', status: 409 }
        : { kind: 'ok', value: undefined },
    );
  },
}));
vi.mock('../shell/api-request', () => ({
  apiRead: () =>
    Promise.resolve({
      identifiers: [{ identifierId: 'old', version: 6, withdrawn: false }],
    }),
}));
vi.mock('../shell/form-result', () => ({
  finish: (outcome: unknown) => Promise.resolve(outcome),
}));

const { saveDocuments, saveFamily } = await import('./personal-actions');

const form = (fields: Readonly<Record<string, string>>): FormData => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
};

beforeEach(() => {
  sent.length = 0;
  recordFails = false;
});

describe('saving a document number', () => {
  const passport = {
    back: '/people/p?lang=en',
    personId: 'p',
    identifierType: 'passport',
    'passport.id': 'old',
    'passport.version': '5',
    'passport.value': 'N1234567',
    'passport.expiresOn': '2031-01-01',
  };

  it('records the new number first, then withdraws the old one at its current version', async () => {
    await saveDocuments(form(passport));

    expect(sent.map(({ method, path }) => `${method} ${path}`)).toEqual([
      'POST /people/p/identifiers',
      'PATCH /people/identifiers/old/withdrawal',
    ]);
    expect(sent[1]?.body).toEqual({ expectedVersion: 6 });
  });

  it('keeps the old number when the new one is refused', async () => {
    recordFails = true;

    await saveDocuments(form(passport));

    expect(sent.map(({ path }) => path)).toEqual(['/people/p/identifiers']);
  });

  it('ignores a kind of number the panel does not change', async () => {
    await saveDocuments(
      form({ personId: 'p', identifierType: 'national-id', 'national-id.value': '1' }),
    );

    expect(sent).toEqual([]);
  });
});

describe('saving the family', () => {
  it('keeps the children named, drops blank rows, and clears a blank spouse', async () => {
    await saveFamily(
      form({
        personId: 'p',
        expectedVersion: '4',
        spouseName: '',
        'child.0.name': 'Lina',
        'child.0.dateOfBirth': '2018-02-03',
        'child.1.name': '',
        'child.2.name': 'Sami',
      }),
    );

    expect(sent[0]?.body).toEqual({
      spouseName: '',
      children: [{ name: 'Lina', dateOfBirth: '2018-02-03' }, { name: 'Sami' }],
      expectedVersion: 4,
    });
  });
});
