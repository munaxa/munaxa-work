import type { PersonView } from '@work/people/contracts';

import type { EmployeeJob } from './employee-jobs';

/**
 * The Department and Status filters of the Employees list (owner pick, 10 Dec 2026). Both work on
 * what the list already reads, the person and their named job, so they add no request: the choices
 * are the departments and statuses the list holds, and filtering narrows the rows it shows.
 */

export interface EmployeeRow {
  readonly person: PersonView;
  readonly job: EmployeeJob | undefined;
}

/** The status a row shows: "Left" once the job has ended, otherwise the person record's own. */
export const rowStatus = (row: EmployeeRow): string =>
  row.job?.ended === true ? 'left' : row.person.status;

/** The order statuses are offered in. */
const STATUS_ORDER = ['active', 'draft', 'left', 'archived', 'merged'];

const NO_DEPARTMENT = '';

export interface FilterChoices {
  readonly departments: readonly string[];
  readonly statuses: readonly string[];
}

/** The departments (by name, in the reader's language) and statuses the list holds. */
export const filterChoices = (rows: readonly EmployeeRow[], locale: string): FilterChoices => {
  const departments = new Set<string>();
  const statuses = new Set<string>();
  for (const row of rows) {
    const department = row.job?.department;
    if (department !== undefined && department !== NO_DEPARTMENT) departments.add(department);
    statuses.add(rowStatus(row));
  }
  return {
    departments: [...departments].sort((left, right) => left.localeCompare(right, locale)),
    statuses: STATUS_ORDER.filter((status) => statuses.has(status)),
  };
};

/** Whether a row passes the chosen department and status; an empty choice passes everything. */
export const passes = (
  row: EmployeeRow,
  department: string | undefined,
  status: string | undefined,
): boolean =>
  (department === undefined || department === '' || row.job?.department === department) &&
  (status === undefined || status === '' || rowStatus(row) === status);
