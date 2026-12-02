import { describe, expect, it } from 'vitest';

import { ADMINISTRATOR, attempt, ask, harnessFor, send, tryAsk } from './letters-test-harness.js';
import { EMPLOYMENT_ID, PERSON_ID, publishedTemplate, requestFor } from './letters-scenarios.js';
import { LettersPermissions } from './letters-permissions.js';
import type { LetterRequested } from './letter-request.use-case.js';
import type { LetterIssued } from './letter-issue.use-case.js';
import type { OwnLettersView } from './self-service.use-case.js';
import type { LettersAudiencePort } from './letters-ports.js';

/**
 * An employee's own letters from the Munaxa Work app (`me/letters`).
 *
 * Proved through the dispatcher, with whose letters they are coming only from the audience port:
 * nothing the app sends can name another employment or person, a template HR did not offer cannot
 * be asked for, and what comes back never carries the approval chain or the letter's content.
 */

const EMPLOYEE = 'user:letters-employee';
const OTHER_EMPLOYMENT = '01900000-0000-7000-8000-000000000011';
const OTHER_PERSON = '01900000-0000-7000-8000-000000000012';

/** A port whose answer the test can change, as a second caller would have a different one. */
const switchable = () => {
  const state: { me: { employmentId: string; personId: string } | undefined } = {
    me: { employmentId: EMPLOYMENT_ID, personId: PERSON_ID },
  };
  const audience: LettersAudiencePort = { ownEmployment: () => Promise.resolve(state.me) };
  return { state, audience };
};

const ownOnly = [LettersPermissions.requestOwn];

describe('My letters (self-service)', () => {
  it('a sign-in with no linked employment sees nothing and asks for nothing', async () => {
    const { state, audience } = switchable();
    const harness = harnessFor({ audience });
    const { letterTemplateId } = await publishedTemplate(harness);

    state.me = undefined;
    const view = await harness.as(EMPLOYEE, () =>
      ask<OwnLettersView>(harness, { queryName: 'letters.my-letters' }),
    );
    const asked = await harness.as(EMPLOYEE, () =>
      attempt(harness, { commandName: 'letters.request-own', letterTemplateId, locale: 'en' }),
    );

    expect(view).toEqual({ linked: false, types: [], requests: [] });
    expect(!asked.ok && asked.error).toMatchObject({
      kind: 'conflict',
      reason: 'no_own_employment',
    });
  });

  it('offers only the letter types HR made requestable, and asks for one as myself', async () => {
    const { audience } = switchable();
    const harness = harnessFor({ audience });
    const offered = await publishedTemplate(harness, {
      name: { en: 'Salary certificate', ar: 'شهادة راتب' },
      requiresApproval: true,
    });
    const hidden = await publishedTemplate(harness, {
      code: 'warning-letter',
      name: { en: 'Warning letter', ar: 'كتاب إنذار' },
      employeeRequestable: false,
    });
    const view = await harness.as(EMPLOYEE, () =>
      ask<OwnLettersView>(harness, { queryName: 'letters.my-letters' }),
    );

    expect(view.types.map((type) => type.letterTemplateId)).toEqual([offered.letterTemplateId]);
    expect(view.types[0]).toMatchObject({
      name: { en: 'Salary certificate' },
      requiresApproval: true,
    });

    const refused = await harness.as(EMPLOYEE, () =>
      attempt(harness, {
        commandName: 'letters.request-own',
        letterTemplateId: hidden.letterTemplateId,
        locale: 'en',
      }),
    );

    expect(!refused.ok && refused.error.kind).toBe('not_found');

    const requested = await harness.as(EMPLOYEE, () =>
      send<LetterRequested>(harness, {
        commandName: 'letters.request-own',
        letterTemplateId: offered.letterTemplateId,
        locale: 'ar',
        purpose: '  Bank account opening  ',
        // Extra fields naming someone else are ignored: the command has no such input.
        employmentId: OTHER_EMPLOYMENT,
        personId: OTHER_PERSON,
      }),
    );

    expect(requested.status).toBe('pending_approval');

    const detail = await harness.as(ADMINISTRATOR, () =>
      ask<{ readonly request: Record<string, unknown> }>(harness, {
        queryName: 'letters.read-request',
        letterRequestId: requested.letterRequestId,
      }),
    );

    expect(detail.request).toMatchObject({
      employmentId: EMPLOYMENT_ID,
      personId: PERSON_ID,
      locale: 'ar',
      purpose: 'Bank account opening',
      requestedBy: EMPLOYEE,
    });
  });

  it('lists only my own requests, and once issued their reference, never the content', async () => {
    const { state, audience } = switchable();
    const harness = harnessFor({ audience });
    const { letterTemplateId } = await publishedTemplate(harness);

    // HR raised one for me and one for a colleague.
    const mine = await requestFor(harness, letterTemplateId);

    state.me = { employmentId: OTHER_EMPLOYMENT, personId: OTHER_PERSON };
    await harness.as(EMPLOYEE, () =>
      send(harness, { commandName: 'letters.request-own', letterTemplateId, locale: 'en' }),
    );
    state.me = { employmentId: EMPLOYMENT_ID, personId: PERSON_ID };

    const issued = await harness.as(ADMINISTRATOR, () =>
      send<LetterIssued>(harness, {
        commandName: 'letters.issue',
        letterRequestId: mine.letterRequestId,
      }),
    );
    const view = await harness.as(EMPLOYEE, () =>
      ask<OwnLettersView>(harness, { queryName: 'letters.my-letters' }),
    );

    expect(view.linked).toBe(true);
    expect(view.requests).toHaveLength(1);
    expect(view.requests[0]).toMatchObject({
      letterRequestId: mine.letterRequestId,
      status: 'issued',
      referenceNumber: issued.referenceNumber,
      name: { en: 'Employment certificate' },
    });

    const body = JSON.stringify(view);

    expect(body).not.toContain('Layla Haddad');
    expect(body).not.toContain(OTHER_EMPLOYMENT);
    expect(body).not.toContain(PERSON_ID);
    expect(body).not.toContain('verification');
  });

  it('refuses a malformed request before it reaches the register', async () => {
    const { audience } = switchable();
    const harness = harnessFor({ audience });
    const { letterTemplateId } = await publishedTemplate(harness);

    for (const bad of [
      { letterTemplateId: 'not-a-uuid', locale: 'en' },
      { letterTemplateId, locale: 'fr' },
      { letterTemplateId, locale: 'en', purpose: '   ' },
      { letterTemplateId, locale: 'en', addressee: 'x'.repeat(201) },
    ]) {
      const result = await harness.as(EMPLOYEE, () =>
        attempt(harness, { commandName: 'letters.request-own', ...bad }),
      );

      expect(!result.ok && result.error.kind).toBe('validation');
    }
  });

  it('needs letter.request-own, and the register’s permissions do not stand in for it', async () => {
    const { audience } = switchable();
    const withoutOwn = harnessFor({
      audience,
      permissions: Object.values(LettersPermissions).filter(
        (permission) => permission !== LettersPermissions.requestOwn,
      ),
    });
    const read = await withoutOwn.as(EMPLOYEE, () =>
      tryAsk(withoutOwn, { queryName: 'letters.my-letters' }),
    );

    expect(!read.ok && read.error.kind).toBe('forbidden');

    const ownOnlyHarness = harnessFor({ audience, permissions: ownOnly });
    const allowed = await ownOnlyHarness.as(EMPLOYEE, () =>
      tryAsk(ownOnlyHarness, { queryName: 'letters.my-letters' }),
    );

    expect(allowed.ok).toBe(true);
  });
});
