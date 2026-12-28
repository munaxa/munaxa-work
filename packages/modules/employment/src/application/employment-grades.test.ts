import { beforeEach, describe, expect, it } from 'vitest';

import type { EmploymentSnapshot } from '../contracts/views.js';
import type { PagedResult } from '@work/kernel';
import type { EmploymentView } from '../contracts/views.js';

import { gradeCodeFor } from '../domain/employment-grade.js';

import {
  TENANT_A,
  TENANT_B,
  anEmployment,
  asTenant,
  ask,
  harnessFor,
  harnessWithStores,
  send,
  testClock,
  type Harness,
} from './employment-test-harness.js';
import type { GradeAffected, GradeView } from './grade.use-case.js';
import { EmploymentPermissions } from './employment-permissions.js';

/**
 * Staff grades (owner, 28 Dec 2026, "Grade list, label only"): the company keeps its own list, and
 * an employment carries one of them as its `employmentClassCode`.
 */
describe('staff grades', () => {
  let harness: Harness;

  beforeEach(() => {
    testClock.reset();
    harness = harnessFor(TENANT_A);
  });

  const define = async (en: string, ar?: string): Promise<GradeAffected> => {
    const result = await send<GradeAffected>(harness, {
      commandName: 'employment.define-grade',
      name: ar === undefined ? { en } : { en, ar },
    });

    if (!result.ok) throw new Error(`expected the grade to be defined: ${JSON.stringify(result)}`);
    return result.value;
  };

  const grades = async (on: Harness = harness): Promise<readonly GradeView[]> => {
    const result = await ask<readonly GradeView[]>(on, { queryName: 'employment.list-grades' });

    if (!result.ok) throw new Error('expected the grades');
    return result.value;
  };

  const gradeOf = async (employmentId: string): Promise<string | undefined> => {
    const read = await ask<EmploymentSnapshot>(harness, {
      queryName: 'employment.read-employment',
      employmentId,
    });

    if (!read.ok) throw new Error('expected a readable employment');
    return read.value.employment.employmentClassCode;
  };

  it('keeps the list in the order it was made, Arabic defaulting to English', () =>
    asTenant(TENANT_A, async () => {
      await define('A');
      await define('B', 'ب');
      await define('Grade C');

      const list = await grades();

      expect(list.map((grade) => grade.code)).toEqual(['a', 'b', 'grade-c']);
      expect(list[0]?.name).toEqual({ en: 'A', ar: 'A' });
      expect(list[1]?.name).toEqual({ en: 'B', ar: 'ب' });
      expect(list.every((grade) => grade.active)).toBe(true);
    }));

  it('refuses a second grade with the same name, and a blank or formula name', () =>
    asTenant(TENANT_A, async () => {
      await define('A');

      const twice = await send(harness, {
        commandName: 'employment.define-grade',
        name: { en: 'a' },
      });
      const blank = await send(harness, {
        commandName: 'employment.define-grade',
        name: { en: ' ' },
      });
      const formula = await send(harness, {
        commandName: 'employment.define-grade',
        name: { en: '=SUM(A1)' },
      });

      expect(twice.ok).toBe(false);
      expect(blank.ok).toBe(false);
      expect(formula.ok).toBe(false);
    }));

  it('gives an employment a grade on the list, changes it and takes it off', () =>
    asTenant(TENANT_A, async () => {
      const a = await define('A');
      const b = await define('B');
      const employment = await anEmployment(harness, { employmentClassCode: a.code });

      expect(await gradeOf(employment.employmentId)).toBe('a');

      const changed = await send(harness, {
        commandName: 'employment.amend-employment',
        employmentId: employment.employmentId,
        employmentClassCode: b.code,
        expectedVersion: 1,
      });

      expect(changed.ok).toBe(true);
      expect(await gradeOf(employment.employmentId)).toBe('b');

      const cleared = await send(harness, {
        commandName: 'employment.amend-employment',
        employmentId: employment.employmentId,
        clearEmploymentClass: true,
        expectedVersion: 2,
      });

      expect(cleared.ok).toBe(true);
      expect(await gradeOf(employment.employmentId)).toBeUndefined();
    }));

  it('refuses a grade that is not on the list, or retired, but keeps one already given', () =>
    asTenant(TENANT_A, async () => {
      const a = await define('A');
      const unknown = await send(harness, {
        commandName: 'employment.create-employment',
        personId: harness.people.add('0190a3e1-0000-7000-8000-0000000000aa'),
        employmentTypeCode: 'full-time',
        startDate: '2026-01-15',
        employmentClassCode: 'z',
      });

      expect(unknown).toMatchObject({
        ok: false,
        error: { kind: 'conflict', reason: 'grade_not_on_list' },
      });

      const employment = await anEmployment(harness, { employmentClassCode: a.code });
      const [listed] = await grades();
      const retired = await send(harness, {
        commandName: 'employment.change-grade',
        gradeId: a.gradeId,
        active: false,
        expectedVersion: listed?.version ?? 0,
      });

      expect(retired.ok).toBe(true);
      expect((await grades())[0]?.active).toBe(false);
      expect(await gradeOf(employment.employmentId)).toBe('a');

      // An unrelated correction to someone who has the retired grade is not refused.
      const corrected = await send(harness, {
        commandName: 'employment.amend-employment',
        employmentId: employment.employmentId,
        employmentClassCode: 'a',
        externalEmployeeNumber: 'OLD-1',
        expectedVersion: 1,
      });

      expect(corrected.ok).toBe(true);

      const another = await anEmploymentRefused(harness, a.code);

      expect(another).toMatchObject({ ok: false, error: { reason: 'grade_not_on_list' } });
    }));

  it('renames a grade without touching the people who have it', () =>
    asTenant(TENANT_A, async () => {
      const a = await define('A');
      const employment = await anEmployment(harness, { employmentClassCode: a.code });
      const renamed = await send(harness, {
        commandName: 'employment.change-grade',
        gradeId: a.gradeId,
        name: { en: 'Senior', ar: 'أول' },
        expectedVersion: 1,
      });

      expect(renamed.ok).toBe(true);
      expect((await grades())[0]?.name).toEqual({ en: 'Senior', ar: 'أول' });
      expect(await gradeOf(employment.employmentId)).toBe('a');
    }));

  it('filters the workforce by grade', () =>
    asTenant(TENANT_A, async () => {
      const a = await define('A');
      const b = await define('B');

      await anEmployment(harness, { employmentClassCode: a.code });
      await anEmployment(harness, { employmentClassCode: b.code });
      await anEmployment(harness, { employmentClassCode: b.code });

      const found = await ask<PagedResult<EmploymentView>>(harness, {
        queryName: 'employment.search',
        employmentClassCode: 'b',
      });

      if (!found.ok) throw new Error('expected a page');
      expect(found.value.items).toHaveLength(2);
    }));

  it("keeps one company's grades from another", async () => {
    await asTenant(TENANT_A, () => define('A'));

    const other = harnessWithStores(TENANT_B, harness.stores);

    await asTenant(TENANT_B, async () => {
      expect(await grades(other)).toEqual([]);
    });
  });

  it('lets a reader of employments list grades, and only a manager change them', () =>
    asTenant(TENANT_A, async () => {
      const reader = harnessWithStores(TENANT_A, harness.stores, [
        EmploymentPermissions.employmentRead,
      ]);

      expect((await ask(reader, { queryName: 'employment.list-grades' })).ok).toBe(true);
      expect(
        (await send(reader, { commandName: 'employment.define-grade', name: { en: 'A' } })).ok,
      ).toBe(false);
    }));
});

const anEmploymentRefused = (harness: Harness, code: string) =>
  send(harness, {
    commandName: 'employment.create-employment',
    personId: harness.people.add('0190a3e1-0000-7000-8000-0000000000bb'),
    employmentTypeCode: 'full-time',
    startDate: '2026-01-15',
    employmentClassCode: code,
  });

describe('a grade code', () => {
  it('comes from the English name, and never repeats', () => {
    expect(gradeCodeFor('Grade A', new Set())).toBe('grade-a');
    expect(gradeCodeFor('A', new Set(['a']))).toBe('a-2');
    expect(gradeCodeFor('A', new Set(['a', 'a-2']))).toBe('a-3');
    expect(gradeCodeFor('أ', new Set())).toBe('grade-1');
  });
});
