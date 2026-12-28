/** The steps of "New employee", in order. `done` is the summary after the last one. */
export const HIRE_STEPS = ['person', 'job', 'finish'] as const;
export type HireStep = (typeof HIRE_STEPS)[number] | 'done';

export const isHireStep = (value: string | undefined): value is HireStep =>
  value === 'done' || HIRE_STEPS.some((step) => step === value);

const IDENTIFIER = /^[0-9a-f-]{36}$/i;

/** An identifier carried between steps, or nothing when the address was edited into something else. */
export const carried = (value: string | undefined): string | undefined =>
  value !== undefined && IDENTIFIER.test(value) ? value : undefined;

/** The address of one step, carrying only the identifiers the steps before it produced. */
export const hireStep = (
  language: 'en' | 'ar',
  step: HireStep,
  ids: { readonly personId?: string; readonly employmentId?: string } = {},
  /** What the job form held, shown again after adding a position (never personal data). */
  kept: Readonly<Record<string, string>> = {},
): string => {
  const query = new URLSearchParams({ lang: language, step });
  if (ids.personId !== undefined) query.set('personId', ids.personId);
  if (ids.employmentId !== undefined) query.set('employmentId', ids.employmentId);
  for (const [name, value] of Object.entries(kept)) query.set(name, value);
  return `/people/hire?${query.toString()}`;
};

/** The job form's fields carried through "add a position": none of them is about the person. */
export const KEPT_JOB_FIELDS = [
  'employmentTypeCode',
  'startDate',
  'contractTypeCode',
  'workingHoursPerWeek',
  'employmentNumber',
  'unitId',
  'managerEmploymentId',
  'employmentClassCode',
  'startNow',
] as const;

const KEPT_LIMIT = 64;

/** A kept value, or nothing when it is missing or longer than any of these fields can be. */
export const keptValue = (value: string | undefined): string | undefined =>
  value === undefined || value === '' || value.length > KEPT_LIMIT ? undefined : value;
