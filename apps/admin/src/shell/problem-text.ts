import announcementsAr from '@work/announcements/locales/ar.json';
import announcementsEn from '@work/announcements/locales/en.json';
import attendanceAr from '@work/attendance/locales/ar.json';
import attendanceEn from '@work/attendance/locales/en.json';
import compensationAr from '@work/compensation/locales/ar.json';
import compensationEn from '@work/compensation/locales/en.json';
import employmentAr from '@work/employment/locales/ar.json';
import employmentEn from '@work/employment/locales/en.json';
import leaveAr from '@work/leave/locales/ar.json';
import leaveEn from '@work/leave/locales/en.json';
import loansAr from '@work/loans/locales/ar.json';
import loansEn from '@work/loans/locales/en.json';
import organizationAr from '@work/organization/locales/ar.json';
import organizationEn from '@work/organization/locales/en.json';
import payrollAr from '@work/payroll/locales/ar.json';
import payrollEn from '@work/payroll/locales/en.json';
import peopleAr from '@work/people/locales/ar.json';
import peopleEn from '@work/people/locales/en.json';
import workflowAr from '@work/workflow/locales/ar.json';
import workflowEn from '@work/workflow/locales/en.json';

import adminAr from '../../locales/ar.json';
import adminEn from '../../locales/en.json';
import type { Language } from './locale';

/**
 * A refusal's reason in the reader's language.
 *
 * When a module refuses a write for a business reason it answers 422 with a catalogue key
 * (`leave.rejection.request_covers_no_working_date`), so that a screen can say it properly. The
 * walkthrough saw that key printed raw. This looks the key up in the owning module's own catalogue,
 * the same words the module ships for its screens, and fills `{placeholders}` it cannot know with
 * nothing rather than braces. Anything that is not a known key is returned as the API wrote it.
 */

const CATALOGUES: Record<Language, readonly unknown[]> = {
  en: [
    leaveEn,
    peopleEn,
    employmentEn,
    organizationEn,
    workflowEn,
    attendanceEn,
    compensationEn,
    loansEn,
    announcementsEn,
    payrollEn,
    // Refusals of modules whose catalogues this portal does not import (identity), in its own.
    adminEn,
  ],
  ar: [
    leaveAr,
    peopleAr,
    employmentAr,
    organizationAr,
    workflowAr,
    attendanceAr,
    compensationAr,
    loansAr,
    announcementsAr,
    payrollAr,
    adminAr,
  ],
};

const KEY = /^[a-z][a-z-]*(\.[a-z0-9_-]+)+$/;

const lookup = (catalogue: unknown, key: string): string | undefined => {
  let value: unknown = catalogue;
  for (const segment of key.split('.')) {
    if (typeof value !== 'object' || value === null) return undefined;
    value = (value as Record<string, unknown>)[segment];
  }
  return typeof value === 'string' ? value : undefined;
};

/**
 * A validator's own sentence ("code must match /^[a-z0-9]…$/ regular expression"): never shown as
 * it is, because a pattern means nothing to the person (owner test 17 Dec 2026).
 */
const VALIDATOR_WORDS = /must match .* regular expression|\/\^.*\$\//u;

export const problemText = (detail: string, language: Language): string => {
  if (VALIDATOR_WORDS.test(detail)) {
    for (const catalogue of CATALOGUES[language]) {
      const found = lookup(catalogue, 'admin.problem.fieldShape');
      if (found !== undefined) return found;
    }
  }
  const key = detail.trim().replace(/\.$/, '');
  if (!KEY.test(key)) return detail;
  for (const catalogue of CATALOGUES[language]) {
    const found = lookup(catalogue, key);
    if (found !== undefined) return found.replace(/\s*\{[a-zA-Z]+\}\s*/g, ' ').trim();
  }
  return detail;
};
