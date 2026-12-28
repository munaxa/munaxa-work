import { accept, refuse, type EmploymentResult } from './employment-rejection.js';

/**
 * A staff grade the company keeps for its own people (owner, 28 Dec 2026: "staff grade like A,
 * B, C"; picked "Grade list, label only").
 *
 * **A label and nothing more.** A grade does not price a salary (Compensation's salary grades do
 * that, under the salary role) and it does not decide leave. It is the company's own word for a
 * person's level, shown on the person, filtered on in the people list and read by the employee in
 * the app.
 *
 * An employment carries its grade as `employmentClassCode`, the classification Employment already
 * stored and never had a list for. The grade's `code` is that value: renaming a grade changes what
 * everybody reads and never touches an employment, and retiring one keeps it on the people who
 * have it while no one new can be given it.
 */
export interface EmploymentGradeState {
  readonly id: string;
  readonly tenantId: string;
  readonly code: string;
  readonly name: Readonly<{ en: string; ar: string }>;
  /** Display order, lowest first. */
  readonly ordinal: number;
  readonly status: 'active' | 'retired';
  readonly version: number;
}

const NAME_LIMIT = 64;

/** Control, bidi and zero-width characters, and a leading spreadsheet formula sign. */
const UNSAFE = /[\p{Cc}\p{Cf}]/u;

const checkedPart = (value: string | undefined, field: string): EmploymentResult<string> => {
  const trimmed = (value ?? '').trim();

  if (trimmed === '') return refuse('grade_name_required', { field });
  if (trimmed.length > NAME_LIMIT) return refuse('text_too_long', { field });
  if (UNSAFE.test(trimmed) || /^[=+\-@]/u.test(trimmed)) {
    return refuse('grade_name_malformed', { field });
  }
  return accept(trimmed);
};

/** Both languages, trimmed. Arabic falls back to English: "A" is "A" in both. */
export const checkedGradeName = (
  name: Readonly<Record<string, string | undefined>>,
): EmploymentResult<{ en: string; ar: string }> => {
  const en = checkedPart(name['en'], 'name.en');

  if (!en.ok) return en;

  const arabic = (name['ar'] ?? '').trim();
  const ar = arabic === '' ? accept(en.value) : checkedPart(arabic, 'name.ar');

  if (!ar.ok) return ar;
  return accept({ en: en.value, ar: ar.value });
};

/**
 * The code a new grade is stored under, from its English name: "Grade A" is `grade-a`. A name with
 * no Latin letter or digit gets `grade-<n>`. `taken` is every code the company already has, so a
 * second "A" is `a-2` rather than a clash.
 */
export const gradeCodeFor = (english: string, taken: ReadonlySet<string>): string => {
  const slug = english
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .slice(0, 48);
  const base = slug === '' ? 'grade' : slug;
  const lowered = new Set([...taken].map((code) => code.toLowerCase()));

  if (slug !== '' && !lowered.has(base)) return base;

  for (let suffix = slug === '' ? 1 : 2; ; suffix += 1) {
    const candidate = `${base}-${String(suffix)}`;

    if (!lowered.has(candidate)) return candidate;
  }
};
