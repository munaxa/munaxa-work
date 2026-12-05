import type { ApprovalStep } from './step-values';

/**
 * The usual leave types of a Jordanian company (owner ask, 5 Dec 2026: "Add these as leave types",
 * with the list of day types and of hourly types from another HR app's screens; the names and
 * wording here are Munaxa's own).
 *
 * Leave itself ships nothing (`leave-type.ts`: "Nothing is seeded"), so these are not seeded: HR
 * adds them with one button on the leave setup screen, which makes each one exactly as the "New
 * leave type" form would (type, rule, publish, apply to the company), as the signed-in person. A
 * type already there, by code or by English name, is left as HR made it.
 *
 * The limits are starting points from the Jordan Labour Law No. 8 of 1996 as amended (2019 and
 * 2023), and each can be changed by adding a new rule:
 * - Annual: 14 days, 21 after five years (Art. 61). The days come from each person's balance
 *   (Give leave days), so no cap is set here.
 * - Sick: 14 days a year on full pay; 14 more when in hospital (Art. 65).
 * - Paternity: 3 days on full pay (Art. 66, 2019).
 * - Death of a first-degree relative: 3 days; second degree: 2 days (Art. 66, 2019).
 * - Hajj: up to 14 days on full pay, once, after five years of service (Art. 61). "Once in a
 *   working life" is not something a rule can count yet, so HR checks it at the HR step.
 * - Marriage, official mission and work from home are company practice, not law.
 *
 * "Extra hours" from the same list is left out on purpose: overtime is already its own request
 * (Overtime claim, ADR-0087), and a second way to record it would count the same hours twice.
 */

const DAY = 8 * 60;
const HOUR = 60;

export interface UsualLeaveType {
  readonly code: string;
  readonly name: { readonly en: string; readonly ar: string };
  readonly unit: 'days' | 'hours';
  readonly paid: boolean;
  readonly steps: readonly ApprovalStep[];
  /** `undefined`: never; `0`: always; otherwise beyond so many minutes. */
  readonly documentBeyondMinutes?: number;
  readonly limits: Readonly<Record<string, number>>;
}

const MANAGER_THEN_HR: readonly ApprovalStep[] = ['line_manager', 'hr'];
const DOCTOR_MANAGER_HR: readonly ApprovalStep[] = ['company_doctor', 'line_manager', 'hr'];

export const USUAL_LEAVE_TYPES: readonly UsualLeaveType[] = [
  {
    code: 'annual',
    name: { en: 'Annual leave', ar: 'إجازة سنوية' },
    unit: 'days',
    paid: true,
    steps: MANAGER_THEN_HR,
    limits: { maximumBackdateDays: 7 },
  },
  {
    code: 'sick',
    name: { en: 'Sick leave', ar: 'إجازة مرضية' },
    unit: 'days',
    paid: true,
    steps: DOCTOR_MANAGER_HR,
    documentBeyondMinutes: DAY,
    limits: { maximumPerYearMinutes: 14 * DAY, maximumBackdateDays: 30 },
  },
  {
    code: 'hospital-sick',
    name: { en: 'Hospital sick leave', ar: 'إجازة مرضية للعلاج في المستشفى' },
    unit: 'days',
    paid: true,
    steps: DOCTOR_MANAGER_HR,
    documentBeyondMinutes: 0,
    limits: { maximumPerYearMinutes: 14 * DAY, maximumBackdateDays: 30 },
  },
  {
    code: 'unpaid',
    name: { en: 'Unpaid leave', ar: 'إجازة بدون راتب' },
    unit: 'days',
    paid: false,
    steps: MANAGER_THEN_HR,
    limits: { maximumBackdateDays: 7 },
  },
  {
    code: 'paternity',
    name: { en: 'Paternity leave', ar: 'إجازة أبوة' },
    unit: 'days',
    paid: true,
    steps: MANAGER_THEN_HR,
    documentBeyondMinutes: 0,
    limits: { maximumPerRequestMinutes: 3 * DAY, maximumBackdateDays: 30 },
  },
  {
    code: 'hajj',
    name: { en: 'Hajj leave', ar: 'إجازة الحج' },
    unit: 'days',
    paid: true,
    steps: MANAGER_THEN_HR,
    limits: { maximumPerRequestMinutes: 14 * DAY, minimumServiceMonths: 60 },
  },
  {
    code: 'bereavement-first-degree',
    name: {
      en: 'Bereavement leave (first-degree relative)',
      ar: 'إجازة وفاة قريب من الدرجة الأولى',
    },
    unit: 'days',
    paid: true,
    steps: MANAGER_THEN_HR,
    limits: { maximumPerRequestMinutes: 3 * DAY, maximumBackdateDays: 30 },
  },
  {
    code: 'bereavement-second-degree',
    name: {
      en: 'Bereavement leave (second-degree relative)',
      ar: 'إجازة وفاة قريب من الدرجة الثانية',
    },
    unit: 'days',
    paid: true,
    steps: MANAGER_THEN_HR,
    limits: { maximumPerRequestMinutes: 2 * DAY, maximumBackdateDays: 30 },
  },
  {
    code: 'marriage',
    name: { en: 'Marriage leave', ar: 'إجازة زواج' },
    unit: 'days',
    paid: true,
    steps: MANAGER_THEN_HR,
    documentBeyondMinutes: 0,
    limits: { maximumPerRequestMinutes: 3 * DAY, maximumBackdateDays: 30 },
  },
  {
    code: 'official-mission',
    name: { en: 'Official mission', ar: 'مهمة رسمية' },
    unit: 'days',
    paid: true,
    steps: MANAGER_THEN_HR,
    limits: { maximumBackdateDays: 7 },
  },
  {
    code: 'work-from-home',
    name: { en: 'Work from home', ar: 'العمل من المنزل' },
    unit: 'days',
    paid: true,
    steps: MANAGER_THEN_HR,
    limits: { maximumBackdateDays: 7 },
  },
  // Hourly leave: asked for from one time to another on one day.
  {
    code: 'personal-hourly',
    name: { en: 'Personal leave (hours)', ar: 'مغادرة شخصية (بالساعات)' },
    unit: 'hours',
    paid: true,
    steps: MANAGER_THEN_HR,
    limits: {
      hourlyMinimumMinutes: 30,
      hourlyMaximumPerDayMinutes: 4 * HOUR,
      hourlyMaximumPerMonthMinutes: 8 * HOUR,
      maximumBackdateDays: 7,
    },
  },
  {
    code: 'sick-hourly',
    name: { en: 'Sick leave (hours)', ar: 'مغادرة مرضية (بالساعات)' },
    unit: 'hours',
    paid: true,
    steps: MANAGER_THEN_HR,
    limits: {
      hourlyMinimumMinutes: 30,
      hourlyMaximumPerDayMinutes: 4 * HOUR,
      maximumBackdateDays: 7,
    },
  },
  {
    code: 'unpaid-hourly',
    name: { en: 'Unpaid leave (hours)', ar: 'مغادرة بدون راتب (بالساعات)' },
    unit: 'hours',
    paid: false,
    steps: MANAGER_THEN_HR,
    limits: { hourlyMinimumMinutes: 30, maximumBackdateDays: 7 },
  },
  {
    code: 'business-hourly',
    name: { en: 'Business leave (hours)', ar: 'مغادرة عمل (بالساعات)' },
    unit: 'hours',
    paid: true,
    steps: MANAGER_THEN_HR,
    limits: { hourlyMinimumMinutes: 30, maximumBackdateDays: 7 },
  },
];

const sameName = (value: string): string => value.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * The usual types not already there. A type counts as there when its code or its English name
 * matches, so a company that made "Annual leave" under the code `demo-annual` is not given a second.
 */
export const missingUsualTypes = (
  existing: readonly { readonly code: string; readonly name: { readonly en: string } }[],
): readonly UsualLeaveType[] => {
  const codes = new Set(existing.map((one) => one.code));
  const names = new Set(existing.map((one) => sameName(one.name.en)));
  return USUAL_LEAVE_TYPES.filter(
    (usual) => !codes.has(usual.code) && !names.has(sameName(usual.name.en)),
  );
};
