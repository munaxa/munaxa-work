/**
 * The HR reports Munaxa Work offers, as Excel files (owner pick, 7 Dec 2026: all fourteen).
 *
 * The list comes from what the common HR systems give an HR team (headcount, joiners and leavers,
 * attendance, leave, claims, payroll, social security, salary changes); the reports are our own.
 *
 * **Who may download what.** Each report is a bulk copy of company data that leaves the product,
 * so each needs the *export* permission of the module it is drawn from, the same permission that
 * module already uses for its own bulk export. The HR administrator holds the people, attendance
 * and leave exports; the payroll administrator holds the payroll and compensation exports, and the
 * salary rule (3 Dec 2026) takes those away from anybody without the salary viewer role. On top of
 * that, every figure inside a report is read with the person's own sign-in, so a report never holds
 * more than its reader could open screen by screen.
 */

export const REPORT_IDS = [
  'employee-list',
  'headcount',
  'joiners-leavers',
  'coming-dates',
  'daily-attendance',
  'late-early',
  'attendance-summary',
  'leave-balances',
  'leave-taken',
  'who-is-off',
  'claims',
  'payroll-summary',
  'social-security',
  'salary-changes',
  'payroll-journal',
  'tax-withholding',
  'tax-year',
  'payroll-cost',
  'pay-audit',
  'bank-transfer',
  // The reports the leading HR systems give most often (owner pick, 13 Dec 2026: all nine).
  'absence',
  'overtime',
  'missed-punches',
  // Owner test 20 Dec 2026: who works which shift, as the month grid HR keeps.
  'shift-roster',
  'salary-register',
  'leave-liability',
  'end-of-service',
  'loans-outstanding',
  'birthdays',
  'assets-held',
] as const;

export type ReportId = (typeof REPORT_IDS)[number];

export const isReportId = (value: string): value is ReportId =>
  (REPORT_IDS as readonly string[]).includes(value);

export type ReportGroup = 'people' | 'time' | 'leave' | 'pay';

/**
 * What the reader chooses before downloading.
 * - `asOf`: one date (a snapshot).
 * - `period`: from and to.
 * - `ahead`: from today to a date (what is coming up).
 * - `run`: one pay run.
 */
export type ReportInput = 'asOf' | 'period' | 'ahead' | 'run';

export interface ReportDefinition {
  readonly id: ReportId;
  readonly group: ReportGroup;
  readonly input: ReportInput;
  /** The export permission that opens it. */
  readonly permission: string;
  /** Whether a department can be chosen. A pay run is not cut by department. */
  readonly byDepartment: boolean;
  /** The longest period it accepts, in days, when it has one. */
  readonly maxDays?: number;
  /** Whether one leave type can be chosen (owner, 13 Dec 2026). */
  readonly byLeaveType?: boolean;
}

const PEOPLE = 'employment.export';
const ATTENDANCE = 'attendance.export';
const LEAVE = 'leave.export';
const PAYROLL = 'payroll.export';
const COMPENSATION = 'compensation.export';
/** The bank transfer list is the approver's, who releases payment (ADR-0096). */
const PAYMENT = 'payroll.payment';

const PERIOD_OF = (permission: string) =>
  ({ input: 'period', permission, byDepartment: true, maxDays: 366 }) as const;

export const REPORTS: readonly ReportDefinition[] = [
  { id: 'employee-list', group: 'people', input: 'asOf', permission: PEOPLE, byDepartment: true },
  { id: 'headcount', group: 'people', input: 'asOf', permission: PEOPLE, byDepartment: true },
  {
    id: 'joiners-leavers',
    group: 'people',
    input: 'period',
    permission: PEOPLE,
    byDepartment: true,
    maxDays: 3_660,
  },
  {
    id: 'coming-dates',
    group: 'people',
    input: 'ahead',
    permission: PEOPLE,
    byDepartment: true,
    maxDays: 366,
  },
  {
    id: 'daily-attendance',
    group: 'time',
    input: 'period',
    permission: ATTENDANCE,
    byDepartment: true,
    maxDays: 62,
  },
  {
    id: 'late-early',
    group: 'time',
    input: 'period',
    permission: ATTENDANCE,
    byDepartment: true,
    maxDays: 366,
  },
  {
    id: 'attendance-summary',
    group: 'time',
    input: 'period',
    permission: ATTENDANCE,
    byDepartment: true,
    maxDays: 62,
  },
  {
    id: 'leave-balances',
    group: 'leave',
    input: 'asOf',
    permission: LEAVE,
    byDepartment: true,
    byLeaveType: true,
  },
  {
    id: 'leave-taken',
    group: 'leave',
    input: 'period',
    permission: LEAVE,
    byDepartment: true,
    maxDays: 366,
    byLeaveType: true,
  },
  {
    id: 'who-is-off',
    group: 'leave',
    input: 'period',
    permission: LEAVE,
    byDepartment: true,
    maxDays: 62,
    byLeaveType: true,
  },
  {
    id: 'claims',
    group: 'leave',
    input: 'period',
    permission: LEAVE,
    byDepartment: true,
    maxDays: 366,
  },
  { id: 'payroll-summary', group: 'pay', input: 'run', permission: PAYROLL, byDepartment: false },
  { id: 'social-security', group: 'pay', input: 'run', permission: PAYROLL, byDepartment: false },
  {
    id: 'salary-changes',
    group: 'pay',
    input: 'period',
    permission: COMPENSATION,
    byDepartment: true,
    maxDays: 3_660,
  },
  // The accountant's reports (owner pick, 8 Dec 2026).
  { id: 'payroll-journal', group: 'pay', input: 'run', permission: PAYROLL, byDepartment: false },
  { id: 'tax-withholding', group: 'pay', input: 'run', permission: PAYROLL, byDepartment: false },
  {
    id: 'tax-year',
    group: 'pay',
    input: 'period',
    permission: PAYROLL,
    byDepartment: false,
    maxDays: 366,
  },
  {
    id: 'payroll-cost',
    group: 'pay',
    input: 'period',
    permission: PAYROLL,
    byDepartment: true,
    maxDays: 366,
  },
  // Who changed pay and who decided each payroll run (payroll item B9).
  {
    id: 'pay-audit',
    group: 'pay',
    input: 'period',
    permission: PAYROLL,
    byDepartment: false,
    maxDays: 366,
  },
  // The salary transfer list for the bank (payroll item A5, ADR-0096).
  { id: 'bank-transfer', group: 'pay', input: 'run', permission: PAYMENT, byDepartment: false },
  // The nine added on 13 Dec 2026. Time reports need the attendance export; the four about money
  // need a pay export, which the salary rule takes from anybody without the salary viewer role.
  { id: 'absence', group: 'time', ...PERIOD_OF(ATTENDANCE) },
  { id: 'overtime', group: 'time', ...PERIOD_OF(ATTENDANCE) },
  { id: 'missed-punches', group: 'time', ...PERIOD_OF(ATTENDANCE) },
  // One month at most: the grid has one column per day.
  {
    id: 'shift-roster',
    group: 'time',
    input: 'period',
    permission: ATTENDANCE,
    byDepartment: true,
    maxDays: 31,
  },
  {
    id: 'salary-register',
    group: 'pay',
    input: 'asOf',
    permission: COMPENSATION,
    byDepartment: true,
  },
  { id: 'leave-liability', group: 'pay', input: 'asOf', permission: PAYROLL, byDepartment: true },
  { id: 'end-of-service', group: 'pay', input: 'asOf', permission: PAYROLL, byDepartment: true },
  { id: 'loans-outstanding', group: 'pay', input: 'asOf', permission: PAYROLL, byDepartment: true },
  {
    id: 'birthdays',
    group: 'people',
    input: 'ahead',
    permission: PEOPLE,
    byDepartment: true,
    maxDays: 366,
  },
  // Who holds which company asset; the Assets reads are still checked one by one.
  { id: 'assets-held', group: 'people', input: 'asOf', permission: PEOPLE, byDepartment: true },
];

/**
 * The reports that can be cut to one employee (owner ask, 9 Dec 2026: the same report, for one
 * person HR picks). Counts by department and the accountant's journal have no per-person meaning,
 * so they keep to the whole company or a department.
 */
const COMPANY_ONLY: readonly ReportId[] = [
  'headcount',
  'joiners-leavers',
  'payroll-journal',
  'payroll-cost',
];

export const byEmployee = (report: ReportDefinition): boolean => !COMPANY_ONLY.includes(report.id);

export const REPORT_GROUPS: readonly ReportGroup[] = ['people', 'time', 'leave', 'pay'];

export const reportById = (id: ReportId): ReportDefinition =>
  REPORTS.find((report) => report.id === id) as ReportDefinition;

/** Every permission that opens at least one report: who sees the Reports item in the menu. */
export const REPORT_PERMISSIONS: readonly string[] = [
  ...new Set(REPORTS.map((report) => report.permission)),
];

/** The reports a person may download, by the grants their session carries. */
export const reportsFor = (grants: readonly string[]): readonly ReportDefinition[] =>
  REPORTS.filter((report) => grants.includes(report.permission));
