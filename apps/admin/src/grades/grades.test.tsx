import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { EmploymentView } from '@work/employment/contracts';

import { filterChoices, passes, type EmployeeRow } from '../people/employee-filters';
import { translator } from '../shell/locale';

import { EmploymentGrade } from './employment-grade';
import { GradeList } from './grade-list';
import { gradeChoices, gradeNameOf, type GradeView } from './grades-api';

/** Staff grades (owner, 28 Dec 2026, "Grade list, label only"). */

const grade = (code: string, en: string, ar: string, active = true): GradeView => ({
  gradeId: `01900000-0000-7000-8000-0000000g${code.padStart(4, '0')}`,
  code,
  name: { en, ar },
  ordinal: 1,
  active,
  version: 1,
});

const GRADES = [grade('a', 'A', 'أ'), grade('b', 'B', 'ب'), grade('c', 'C', 'ج', false)];
const MANAGER = { grants: ['employment.employment.manage'] } as never;

const employment = (code?: string): EmploymentView => ({
  employmentId: '01900000-0000-7000-8000-00000000e001',
  employmentNumber: 'EMP-2026-000001',
  personId: '01900000-0000-7000-8000-00000000p001',
  status: 'active',
  employmentTypeCode: 'full-time',
  originalHireDate: '2021-08-15',
  startDate: '2021-08-15',
  asOf: '2026-12-28',
  metadata: {},
  version: 3,
  ...(code === undefined ? {} : { employmentClassCode: code }),
});

describe('staff grades in the admin website', () => {
  it('names a grade in the reader’s language and offers only grades in use', () => {
    expect(gradeNameOf(GRADES, 'b', 'ar')).toBe('ب');
    expect(gradeNameOf(GRADES, 'z', 'en')).toBeUndefined();
    expect(gradeChoices(GRADES, 'en').map((choice) => choice.value)).toEqual(['a', 'b']);
    // A retired grade stays offered to the person who already has it.
    expect(gradeChoices(GRADES, 'en', 'c').map((choice) => choice.value)).toEqual(['a', 'b', 'c']);
  });

  it('lists the grades with their state, and the manage buttons only for a manager', () => {
    const t = translator('en');
    const managed = renderToStaticMarkup(
      <GradeList t={t} grades={GRADES} back="/grades?lang=en" canManage />,
    );
    const read = renderToStaticMarkup(
      <GradeList t={t} grades={GRADES} back="/grades?lang=en" canManage={false} />,
    );

    expect(managed).toContain('Retired');
    expect(managed).toContain('Bring back');
    expect(read).not.toContain('Rename');
  });

  it('shows the job’s grade on the employee page, with Change grade for a manager', () => {
    const t = translator('en');
    const html = renderToStaticMarkup(
      <EmploymentGrade
        t={t}
        language="en"
        employment={employment('b')}
        grades={GRADES}
        profile={MANAGER}
        back="/people/x"
      />,
    );
    const none = renderToStaticMarkup(
      <EmploymentGrade
        t={t}
        language="en"
        employment={employment()}
        grades={GRADES}
        profile={undefined}
        back="/people/x"
      />,
    );

    expect(html).toContain('>B<');
    expect(html).toContain('Change grade');
    expect(html).toContain('value="3"');
    expect(none).toContain('No grade');
    expect(none).not.toContain('Change grade');
  });

  it('filters the Employees list by grade', () => {
    const row = (grade?: string): EmployeeRow =>
      ({
        person: { status: 'active' },
        job: { ended: false, ...(grade === undefined ? {} : { grade }) },
      }) as EmployeeRow;
    const rows = [row('A'), row('B'), row()];

    expect(filterChoices(rows, 'en').grades).toEqual(['A', 'B']);
    expect(rows.filter((one) => passes(one, undefined, undefined, 'B'))).toHaveLength(1);
    expect(rows.filter((one) => passes(one, undefined, undefined, ''))).toHaveLength(3);
  });
});
