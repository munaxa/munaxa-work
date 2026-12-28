import {
  success,
  uuidV7,
  type Command,
  type CommandHandler,
  type HandlerFailure,
  type Query,
  type QueryHandler,
  type Result,
  type Transaction,
} from '@work/kernel';

import {
  checkedGradeName,
  gradeCodeFor,
  type EmploymentGradeState,
} from '../domain/employment-grade.js';

import { conflicted, currentTenant, notFound, refusedBy } from './employment-context.js';
import { EmploymentPermissions } from './employment-permissions.js';
import type { EmploymentDependencies } from './employment-dependencies.js';

/**
 * The company's staff grades: A, B, C, or whatever it calls its levels (owner, 28 Dec 2026, "Grade
 * list, label only"). Kept under the same right as an employment's other classifications, and read
 * under the right to read an employment, so no new role is needed to use them.
 */

export interface GradeView {
  readonly gradeId: string;
  readonly code: string;
  readonly name: Readonly<{ en: string; ar: string }>;
  readonly ordinal: number;
  readonly active: boolean;
  readonly version: number;
}

const gradeView = (state: EmploymentGradeState): GradeView => ({
  gradeId: state.id,
  code: state.code,
  name: state.name,
  ordinal: state.ordinal,
  active: state.status === 'active',
  version: state.version,
});

export interface ListGrades extends Query {
  readonly queryName: 'employment.list-grades';
}

export const listGradesHandler = (
  dependencies: EmploymentDependencies,
): QueryHandler<ListGrades, readonly GradeView[]> => ({
  queryName: 'employment.list-grades',
  permission: EmploymentPermissions.employmentRead,

  handle: async () =>
    dependencies.unitOfWork.execute(async (transaction) =>
      success((await dependencies.stores.grades.all(transaction)).map(gradeView)),
    ),
});

export interface DefineGradeCommand extends Command {
  readonly commandName: 'employment.define-grade';
  readonly name: Readonly<Record<string, string>>;
}

export interface GradeAffected {
  readonly gradeId: string;
  readonly code: string;
}

/** A new grade goes to the end of the list. Two grades may not share a name. */
export const defineGradeHandler = (
  dependencies: EmploymentDependencies,
): CommandHandler<DefineGradeCommand, GradeAffected> => ({
  commandName: 'employment.define-grade',
  permission: EmploymentPermissions.employmentManage,

  handle: async (command) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const name = checkedGradeName(command.name);

      if (!name.ok) return refusedBy(name.error);

      const existing = await dependencies.stores.grades.all(transaction);

      if (sameName(existing, name.value.en)) return conflicted('grade_name_taken');

      const state: EmploymentGradeState = {
        id: uuidV7(dependencies.clock.now().getTime()),
        tenantId: currentTenant(),
        code: gradeCodeFor(name.value.en, new Set(existing.map((grade) => grade.code))),
        name: name.value,
        ordinal: existing.reduce((highest, grade) => Math.max(highest, grade.ordinal), 0) + 1,
        status: 'active',
        version: 0,
      };

      await dependencies.stores.grades.insert(transaction, state);
      return success({ gradeId: state.id, code: state.code });
    }),
});

const sameName = (
  grades: readonly EmploymentGradeState[],
  english: string,
  except?: string,
): boolean =>
  grades.some(
    (grade) =>
      grade.id !== except &&
      grade.status === 'active' &&
      grade.name.en.toLowerCase() === english.toLowerCase(),
  );

export interface ChangeGradeCommand extends Command {
  readonly commandName: 'employment.change-grade';
  readonly gradeId: string;
  readonly name?: Readonly<Record<string, string>>;
  /** Retire (false) or bring back (true). A retired grade stays on the people who have it. */
  readonly active?: boolean;
  readonly expectedVersion: number;
}

/** Renames a grade, or retires it or brings it back. The code people carry never changes. */
export const changeGradeHandler = (
  dependencies: EmploymentDependencies,
): CommandHandler<ChangeGradeCommand, GradeAffected> => ({
  commandName: 'employment.change-grade',
  permission: EmploymentPermissions.employmentManage,

  handle: async (command) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const grades = await dependencies.stores.grades.all(transaction);
      const grade = grades.find((row) => row.id === command.gradeId);

      if (grade === undefined) return notFound('grade');

      const name = command.name === undefined ? undefined : checkedGradeName(command.name);

      if (name !== undefined && !name.ok) return refusedBy(name.error);

      const changed: EmploymentGradeState = {
        ...grade,
        ...(name === undefined ? {} : { name: name.value }),
        ...(command.active === undefined
          ? {}
          : { status: command.active ? ('active' as const) : ('retired' as const) }),
      };

      if (changed.status === 'active' && sameName(grades, changed.name.en, grade.id)) {
        return conflicted('grade_name_taken');
      }
      await dependencies.stores.grades.update(transaction, changed, command.expectedVersion);
      return success({ gradeId: grade.id, code: grade.code });
    }),
});

/**
 * An employment may be given only a grade on the company's list that is not retired. A grade it
 * already has stays valid after it is retired, so an unrelated correction is never refused.
 */
export const checkGrade = async (
  dependencies: EmploymentDependencies,
  transaction: Transaction,
  code: string | undefined,
  current?: string,
): Promise<Result<void, HandlerFailure>> => {
  if (code === undefined || code === current) return success(undefined);

  const grades = await dependencies.stores.grades.all(transaction);
  const grade = grades.find((row) => row.code === code);

  if (grade === undefined || grade.status !== 'active') return conflicted('grade_not_on_list');
  return success(undefined);
};
