import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { translator } from '../shell/locale';
import { LettersSection } from './record-letters';
import { aFullRecord, anIssuedLetter } from './record.fixture';

const t = translator('en');

describe("a person's letters (owner, 13 Dec 2026)", () => {
  it('names each letter and links it to a page that prints it', () => {
    const letter = anIssuedLetter();
    const record = {
      ...aFullRecord(),
      letterTypes: [
        {
          letterTemplateId: letter.letterTemplateId,
          code: 'salary-certificate',
          name: { en: 'Salary certificate', ar: 'شهادة راتب' },
          category: 'salary',
          requiresApproval: false,
          employeeRequestable: true,
          active: true,
          version: 1,
        },
      ],
    };
    const html = renderToStaticMarkup(<LettersSection t={t} language="en" record={record} />);

    expect(html).toContain('Salary certificate');
    expect(html).toContain(`href="/letters/issued/${letter.issuedLetterId}?lang=en"`);
  });

  it('lists a request still waiting, with a link to it', () => {
    const letter = anIssuedLetter();
    const record = {
      ...aFullRecord(),
      letters: [],
      letterRequests: [
        {
          letterRequestId: letter.letterRequestId,
          letterTemplateId: letter.letterTemplateId,
          letterTemplateVersionId: letter.letterTemplateVersionId,
          employmentId: letter.employmentId,
          personId: letter.personId,
          locale: 'en',
          status: 'pending_approval',
          requestedBy: 'user:someone',
          requestedAt: new Date('2026-12-10T08:00:00Z'),
          approvalState: 'pending',
          version: 1,
        },
      ],
    };
    const html = renderToStaticMarkup(<LettersSection t={t} language="en" record={record} />);

    expect(html).toContain('Waiting to be issued');
    expect(html).toContain('href="/letters?lang=en#requests"');
  });
});
