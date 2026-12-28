import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PersonView } from '@work/people/contracts';

import { translator as adminTranslator } from '../shell/locale';

import { matches, type EmployeeJob } from './employee-jobs';
import { filterChoices, passes, rowStatus } from './employee-filters';
import { EmployeeTable } from './employee-table';
import { translator } from './locale';

/** The Employees list (3 Dec 2026): "Name, employee number", photo, names, search. */

const PERSON = '01900000-0000-7000-8000-00000000p001';

const person = (overrides: Partial<PersonView> = {}): PersonView => ({
  personId: PERSON,
  personNumber: 'P-0001',
  legalName: { en: 'Yousef Haddad', ar: 'يوسف حداد' },
  status: 'active',
  asOf: '2026-12-03',
  metadata: {},
  version: 1,
  sensitiveWithheld: false,
  ...overrides,
});

const job: EmployeeJob = {
  employmentId: '01900000-0000-7000-8000-00000000e001',
  employmentNumber: 'EMP-2026-000007',
  startDate: '2026-01-04',
  ended: false,
  position: 'Accountant',
  department: 'Finance',
};

const html = (node: ReactNode): string => renderToStaticMarkup(node);

const table = (rows: readonly { person: PersonView; job: EmployeeJob | undefined }[]): string =>
  html(
    <EmployeeTable
      t={adminTranslator('en')}
      people={translator('en')}
      language="en"
      rows={rows}
      actionsFor={() => null}
    />,
  );

describe('the Employees list', () => {
  it('shows the name with the employee number under it, the job, and opens the profile', () => {
    const markup = table([{ person: person(), job }]);

    expect(markup).toContain('Yousef Haddad</a>');
    expect(markup).toContain('EMP-2026-000007</bdi>');
    expect(markup).toContain('Accountant');
    expect(markup).toContain('Finance');
    expect(markup).toContain(`href="/people/${PERSON}?lang=en"`);
    expect(markup).not.toContain('01900000…');
  });

  it('shows the photo People holds, and initials otherwise', () => {
    const withPhoto = table([
      { person: person({ photoDocumentId: 'people-photo.0190abcd' }), job },
    ]);
    expect(withPhoto).toContain(`/people/${PERSON}/photo?v=0190abcd`);

    const without = table([{ person: person(), job }]);
    expect(without).not.toContain('/photo?');
    expect(without).toContain('YH');
  });

  it('opens the person for somebody with no job yet, with no person number (22 Dec 2026)', () => {
    const markup = table([{ person: person(), job: undefined }]);

    expect(markup).not.toContain('P-0001');
    expect(markup).not.toContain('EMP-');
    expect(markup).toContain(`/people/${PERSON}?lang=en`);
  });

  it('finds people by either name, by person number and by employee number', () => {
    for (const term of ['yousef', 'حداد', 'p-0001', '000007', '']) {
      expect([term, matches(person(), job, term)]).toEqual([term, true]);
    }
    expect(matches(person(), job, 'lina')).toBe(false);
  });

  it('says "Left" for an ended job and keeps the department under the position (10 Dec 2026)', () => {
    const markup = table([{ person: person(), job: { ...job, ended: true } }]);

    expect(markup).toContain('>Left<');
    expect(markup).toMatch(/Accountant<\/span><span[^>]*>Finance</);
    expect(rowStatus({ person: person(), job: { ...job, ended: true } })).toBe('left');
  });

  it('offers the departments and statuses the list holds, and filters by them', () => {
    const it2 = { ...job, department: 'Human Resources' };
    const rows = [
      { person: person(), job },
      { person: person({ personId: 'p2', status: 'draft' }), job: it2 },
      { person: person({ personId: 'p3' }), job: undefined },
    ];

    expect(filterChoices(rows, 'en')).toEqual({
      departments: ['Finance', 'Human Resources'],
      statuses: ['active', 'draft'],
      grades: [],
    });
    expect(rows.filter((row) => passes(row, 'Finance', undefined))).toHaveLength(1);
    expect(rows.filter((row) => passes(row, undefined, 'draft'))).toHaveLength(1);
    expect(rows.filter((row) => passes(row, '', ''))).toHaveLength(3);
  });
});
