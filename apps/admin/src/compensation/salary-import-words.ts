import type { ImportWords } from './salary-import';

/** The salary import's words in the reader's language, for the client form. */

const KEYS = [
  'title',
  'lead',
  'download',
  'file',
  'check',
  'checked',
  'rowProblem',
  'importRows',
  'done',
  'column.row',
  'column.employee',
  'column.payItem',
  'column.amount',
  'column.startsOn',
  'problem.unknownPerson',
  'problem.unknownItem',
  'problem.badAmount',
  'problem.badDate',
  'refused.unreadable',
  'refused.noPlan',
  'refused.notTemplate',
  'refused.tooMany',
  'refused.nothing',
  'refused.notAllowed',
  'refused.failed',
] as const;

export const importWords = (t: (key: string) => string): ImportWords =>
  Object.fromEntries(KEYS.map((key) => [key, t(`admin.salaryImport.${key}`)]));
