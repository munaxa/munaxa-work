import { apiRead } from '../shell/api-request';
import type { Language } from '../shell/locale';

/**
 * The company's staff grades (owner, 28 Dec 2026: "staff grade like A, B, C"; picked "Grade list,
 * label only"), as Employment lists them at `/employment-grades`. A grade is a label on a person:
 * it does not price a salary and does not decide leave.
 */
export interface GradeView {
  readonly gradeId: string;
  readonly code: string;
  readonly name: Readonly<{ en: string; ar: string }>;
  readonly ordinal: number;
  readonly active: boolean;
  readonly version: number;
}

/** Every grade, retired ones included, in the company's order; empty when it cannot be read. */
export const loadGrades = async (): Promise<readonly GradeView[]> =>
  (await apiRead<readonly GradeView[]>('/employment-grades')) ?? [];

/** A grade's name in the reader's language. */
export const gradeName = (grade: GradeView, language: Language): string =>
  language === 'ar' ? grade.name.ar : grade.name.en;

/** The name of the grade an employment carries, by its code; `undefined` for none or unknown. */
export const gradeNameOf = (
  grades: readonly GradeView[],
  code: string | undefined,
  language: Language,
): string | undefined => {
  if (code === undefined) return undefined;
  const grade = grades.find((one) => one.code === code);
  return grade === undefined ? undefined : gradeName(grade, language);
};

/** The grades HR may give: the active ones, plus the one this person already has. */
export const gradeChoices = (
  grades: readonly GradeView[],
  language: Language,
  current?: string,
): readonly { readonly value: string; readonly label: string }[] =>
  grades
    .filter((grade) => grade.active || grade.code === current)
    .map((grade) => ({ value: grade.code, label: gradeName(grade, language) }));

/** The grades HR may give a new job, for a select: the active ones, in the company's order. */
export const activeGradeChoices = async (
  language: Language,
): Promise<readonly { readonly value: string; readonly label: string }[]> =>
  gradeChoices(await loadGrades(), language);
