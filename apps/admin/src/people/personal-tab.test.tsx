import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PersonProfileView } from '@work/people/contracts';
import type { PositionView } from '@work/organization/contracts';

import { PositionChange } from '../organization/position-change';
import { translator } from '../shell/locale';

import { JobDescription } from './person-job-tabs';
import { personTabs, tabForJobTab } from './person-tabs';
import { FamilyBox, IdentityBox } from './personal-identity';
import { ForeignBox } from './personal-documents';

/**
 * The one employee page (owner 22 Dec 2026): the Personal tab's boxes and their Change panels, the
 * job description that comes from the position, and where an old job address now opens.
 */

const en = translator('en');
const unescaped = (markup: string): string => markup.replaceAll('&#x27;', "'");
const PERSON = '01900000-0000-7000-8000-00000000p001';
const BACK = `/people/${PERSON}?lang=en`;

const profile = (overrides: Partial<PersonProfileView['person']> = {}): PersonProfileView => ({
  person: {
    personId: PERSON,
    personNumber: 'P-20261222-ABC123',
    legalName: { en: 'Reem Haddad', ar: 'ريم حداد' },
    status: 'active',
    asOf: '2026-12-22',
    metadata: {},
    version: 4,
    sensitiveWithheld: false,
    dateOfBirth: '1990-05-01',
    motherName: 'Salma',
    maritalStatusCode: 'married',
    spouseName: 'Omar Haddad',
    children: [{ name: 'Lina', dateOfBirth: '2018-02-03' }],
    ...overrides,
  },
  names: [],
  identifiers: [
    {
      identifierId: '01900000-0000-7000-8000-0000000id001',
      identifierType: 'national-id',
      maskedValue: '••••••4321',
      isPrimary: true,
      withdrawn: false,
      version: 2,
    },
  ],
  nationalities: [
    { nationalityId: 'n1', countryCode: 'JO', isPrimary: true, withdrawn: false, version: 1 },
  ],
  withheld: [],
});

const reader = (grants: readonly string[]) => ({ tenantId: 't', membershipId: 'm', grants });

const render = (node: Parameters<typeof renderToStaticMarkup>[0]): string =>
  unescaped(renderToStaticMarkup(node));

describe('the Personal tab', () => {
  it('shows what a company asks for when it hires, and no person number', () => {
    const props = { t: en, language: 'en' as const, profile: profile(), back: BACK };
    const markup =
      render(<IdentityBox {...props} reader={reader([])} />) +
      render(
        <FamilyBox
          {...props}
          reader={reader([])}
          taxFlags={{ familyBook: true, dependants: false }}
        />,
      );

    for (const value of ['Reem Haddad', 'ريم حداد', 'Salma', '••••••4321', 'Omar Haddad', 'Lina']) {
      expect([value, markup.includes(value)]).toEqual([value, true]);
    }
    expect(markup).toContain(en('admin.personal.marital.married'));
    expect(markup).not.toContain('P-20261222-ABC123');
    // Nobody is asked about family members with a disability (owner 22 Dec 2026).
    expect(markup.toLowerCase()).not.toContain('disabilit');
  });

  it('offers Change only to somebody who may change the person, with the record in view', () => {
    const props = { t: en, language: 'en' as const, back: BACK };
    const manager = reader(['people.person.manage']);
    const everything = reader([
      'people.person.manage',
      'people.nationality.manage',
      'people.identifier.manage',
    ]);

    const open = render(<IdentityBox {...props} profile={profile()} reader={everything} />);
    expect(open).toContain(en('admin.personal.change'));
    expect(open).toContain('name="national-id.value"');
    expect(open).toContain('name="nationality"');

    // Only the fields this reader's rights can save, so Save never half-succeeds (review L-1).
    const personOnly = render(<IdentityBox {...props} profile={profile()} reader={manager} />);
    expect(personOnly).toContain('name="motherName"');
    expect(personOnly).not.toContain('name="national-id.value"');
    expect(personOnly).not.toContain('name="nationality"');

    expect(
      render(<IdentityBox {...props} profile={profile()} reader={reader([])} />),
    ).not.toContain(en('admin.personal.change'));
    // Opened without the sensitive fields, Save would write blanks over them: no Change.
    expect(
      render(
        <FamilyBox
          {...props}
          profile={profile({ sensitiveWithheld: true })}
          reader={manager}
          taxFlags={undefined}
        />,
      ),
    ).not.toContain(en('admin.personal.change'));
  });

  it('lists passport, work and residence permits, changed by a holder of the identifier right', () => {
    const props = { t: en, language: 'en' as const, profile: profile(), back: BACK };

    const markup = render(<ForeignBox {...props} reader={reader(['people.identifier.manage'])} />);

    expect(markup).toContain(en('admin.personal.documents.passport'));
    expect(markup).toContain('value="work-permit"');
    expect(markup).toContain('name="residence-permit.expiresOn"');
  });
});

describe('the job description', () => {
  it('comes from the position, read only, with the way to add one when it has none', () => {
    const job = {
      employmentId: 'e1',
      employmentNumber: 'AMCO101',
      startDate: '2026-01-01',
      ended: false,
      position: 'Accountant',
      department: 'Finance',
    };

    const written = render(
      <JobDescription t={en} language="en" job={{ ...job, description: 'Keeps the books.' }} />,
    );
    expect(written).toContain('Keeps the books.');
    expect(written).not.toContain('<textarea');

    const missing = render(<JobDescription t={en} language="en" job={job} />);
    expect(missing).toContain(en('admin.personJob.noDescription'));
    expect(missing).toContain('/organization?view=positions&amp;lang=en');
  });

  it('is pasted once on the position, in both languages', () => {
    const position = {
      id: 'pos1',
      code: 'ACC',
      title: { en: 'Accountant', ar: 'محاسب' },
      description: { en: 'Keeps the books.', ar: 'يمسك الدفاتر.' },
      status: 'active',
      version: 3,
    } as unknown as PositionView;

    const markup = render(
      <table>
        <tbody>
          <tr>
            <PositionChange
              t={en}
              language="en"
              position={position}
              back="/organization?view=positions"
              profile={reader(['organization.position.manage'])}
            />
          </tr>
        </tbody>
      </table>,
    );

    expect(markup).toContain('name="description.en"');
    expect(markup).toContain('name="description.ar"');
    expect(markup).toContain('Keeps the books.');
    expect(markup).toContain('name="expectedVersion" value="3"');
  });
});

describe('the tabs', () => {
  it('shows only Personal for somebody never hired, and every tab once they have a job', () => {
    expect(personTabs(en, PERSON, 'en', false).map((tab) => tab.key)).toEqual(['personal']);
    expect(personTabs(en, PERSON, 'en', true).map((tab) => tab.key)).toEqual([
      'personal',
      'job',
      'attendance',
      'leave',
      'pay',
      'documents',
      'more',
    ]);
  });

  it("opens an old job address's tab on the tab that holds it now", () => {
    expect(tabForJobTab(undefined)).toBe('job');
    expect(tabForJobTab('overview')).toBe('job');
    expect(tabForJobTab('growth')).toBe('more');
    expect(tabForJobTab('leave')).toBe('leave');
    expect(tabForJobTab('anything')).toBe('job');
  });
});
