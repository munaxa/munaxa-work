'use server';

import { apiSend, type WriteOutcome } from '../shell/api-write';
import { backOf, optionalNumber, optionalText, segment, text } from '../shell/form-data';
import { finish, refuse } from '../shell/form-result';

/**
 * Keeping the company's staff grades and giving one to a job (owner, 28 Dec 2026, "Grade list,
 * label only"). Each is Employment's own operation under `employment.employment.manage`; the API
 * decides, and the page says what it answered, naming the two refusals a person can act on.
 */

const REASONS: Readonly<Record<string, string>> = {
  grade_name_taken: 'admin.grades.taken',
  grade_not_on_list: 'admin.grades.notOnList',
};

/** The refusal's own words when the API named one of the reasons above. */
const reasonKey = (outcome: WriteOutcome<unknown>): string | undefined => {
  if (outcome.kind === 'ok') return undefined;
  const said = `${outcome.code ?? ''} ${outcome.detail ?? ''}`;
  return Object.entries(REASONS).find(([reason]) => said.includes(reason))?.[1];
};

const done = async (
  outcome: WriteOutcome<unknown>,
  back: string,
  successKey: string,
): Promise<never> => {
  const key = reasonKey(outcome);
  return key === undefined ? finish(outcome, back, successKey) : refuse(back, key);
};

const nameOf = (form: FormData): { en: string; ar?: string } => {
  const ar = optionalText(form, 'nameAr')?.trim();
  return { en: text(form, 'nameEn').trim(), ...(ar === undefined || ar === '' ? {} : { ar }) };
};

/** Adds a grade at the end of the list. */
export const addGrade = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const name = nameOf(form);
  if (name.en === '') return refuse(back, 'admin.grades.nameRequired');
  return done(await apiSend('POST', '/employment-grades', { name }), back, 'admin.grades.added');
};

/** Renames a grade; the people who have it keep it. */
export const renameGrade = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const name = nameOf(form);
  if (name.en === '') return refuse(back, 'admin.grades.nameRequired');
  const outcome = await apiSend('PATCH', `/employment-grades/${segment(form, 'gradeId')}`, {
    name,
    expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
  });
  return done(outcome, back, 'admin.grades.renamed');
};

/** Retires a grade (no one new can be given it) or brings it back. */
export const setGradeActive = async (form: FormData): Promise<void> => {
  const active = text(form, 'active') === 'true';
  const outcome = await apiSend('PATCH', `/employment-grades/${segment(form, 'gradeId')}`, {
    active,
    expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
  });
  return done(outcome, backOf(form), active ? 'admin.grades.restored' : 'admin.grades.retired');
};

/** Gives a job a grade, changes it, or takes it off ("No grade"). */
export const setEmploymentGrade = async (form: FormData): Promise<void> => {
  const code = optionalText(form, 'employmentClassCode')?.trim() ?? '';
  const outcome = await apiSend('PATCH', `/employments/${segment(form, 'employmentId')}`, {
    ...(code === '' ? { clearEmploymentClass: true } : { employmentClassCode: code }),
    expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
  });
  return done(outcome, backOf(form), 'admin.grades.given');
};
