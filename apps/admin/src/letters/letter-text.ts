/**
 * The pieces of HR's letter form that are plain text work: the code a letter type is stored under,
 * the placeholders its text uses, and the sources those placeholders read.
 */

/** The kinds of letter HR picks from. Stored as a code, never translated. */
export const CATEGORIES: readonly string[] = [
  'employment',
  'salary',
  'experience',
  'embassy',
  'other',
];

/** The placeholders HR may use, as the Letters API fills them in. */
export const PLACEHOLDERS: readonly string[] = [
  'person.fullName',
  'person.fullNameAr',
  'employment.employmentNumber',
  'employment.startDate',
  'organization.legalName',
  'organization.legalNameAr',
  'salary.monthly',
];

const SOURCES = new Set(['person', 'employment', 'organization', 'salary', 'payroll']);
const PLACEHOLDER = /\{\{\s*([^{}]+?)\s*\}\}/gu;

/** `Employment certificate` → `employment-certificate`. A name in Arabic only gets `letter`. */
export const codeFrom = (name: string): string => {
  const code = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .slice(0, 60)
    .replace(/-+$/u, '');
  return code === '' ? 'letter' : code;
};

/** Every `{{ name }}` the text uses, once each, in the order they first appear. */
export const placeholdersOf = (body: string): string[] => [
  ...new Set([...body.matchAll(PLACEHOLDER)].map((match) => match[1] ?? '')),
];

/** The sources the placeholders read from: what the letter is allowed to show. */
export const sourcesOf = (variables: readonly string[]): string[] => [
  ...new Set(
    variables
      .map((variable) => variable.split('.')[0] ?? '')
      .filter((source) => SOURCES.has(source)),
  ),
];
