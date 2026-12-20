import type { ReportId } from './catalogue';

/**
 * What the first sheet of each report holds, shown on the Reports page before downloading (owner,
 * 13 Dec 2026: "columns in the file"). Keys under `admin.reports.column`; `person` stands for the
 * three columns that open almost every report (number, name, department) and `payItems` for the
 * pay items of the run, which differ per company.
 *
 * A test checks every key has words in both languages.
 */

const P = 'person';

export const REPORT_COLUMNS: Readonly<Record<ReportId, readonly string[]>> = {
  'employee-list': [
    P,
    'position',
    'manager',
    'contractType',
    'status',
    'startDate',
    'contractEnds',
  ],
  headcount: ['measure', 'value'],
  'joiners-leavers': ['measure', 'value'],
  'coming-dates': [P, 'what', 'detail', 'date', 'daysLeft'],
  'daily-attendance': ['date', P, 'status', 'firstIn', 'lastOut', 'hoursWorked', 'lateMinutes'],
  'late-early': [P, 'lateTimes', 'lateMinutes', 'earlyTimes', 'earlyMinutes'],
  'attendance-summary': [
    P,
    'workingDays',
    'daysPresent',
    'daysAbsent',
    'daysOnLeave',
    'hoursWorked',
  ],
  'leave-balances': [P, 'leaveType', 'unit', 'earned', 'used', 'available'],
  'leave-taken': [P, 'leaveType', 'from', 'to', 'amount', 'unit', 'status'],
  'who-is-off': [P, 'date'],
  claims: ['date', P, 'claimType', 'hours', 'amount', 'status'],
  'payroll-summary': [P, 'currency', 'payItems', 'gross', 'totalDeductions', 'net'],
  'social-security': [P, 'contributionWage', 'employeeShare', 'employerShare', 'totalContribution'],
  'salary-changes': [P, 'payItem', 'before', 'after', 'difference', 'effectiveFrom'],
  'payroll-journal': ['account', 'purpose', 'debit', 'credit'],
  'tax-withholding': [P, 'gross', 'employeeShare', 'incomeTax', 'totalWithheld'],
  'tax-year': [P, 'payMonths', 'gross', 'incomeTax', 'totalWithheld'],
  'payroll-cost': ['department', 'month', 'gross', 'employerShare', 'cost'],
  'pay-audit': [P, 'changeType', 'effectiveFrom', 'requestedBy', 'approval'],
  'bank-transfer': ['number', 'name', 'accountHolder', 'iban', 'amount', 'valueDate'],
  absence: [P, 'noShowDays', 'absenceHours', 'unpaidHours'],
  overtime: [P, 'overtimeDays', 'overtimeHours', 'approvedHours', 'waitingHours'],
  'missed-punches': ['date', P, 'what', 'followUp', 'fixAsked'],
  'shift-roster': [P, 'eachDay', 'daysOf'],
  'salary-register': [P, 'position', 'currency', 'payItems', 'fixedPay'],
  'leave-liability': [P, 'fixedPay', 'dailyWage', 'unusedDays', 'liability'],
  'end-of-service': [P, 'startDate', 'yearsOfService', 'sscCategory', 'fixedPay', 'liability'],
  'loans-outstanding': [P, 'kind', 'amount', 'repaid', 'remaining', 'status'],
  birthdays: [P, 'what', 'date', 'years', 'daysLeft'],
  'assets-held': [P, 'assetKind', 'assetTag', 'serialNumber', 'issuedOn', 'daysHeld'],
};

const PERSON = ['number', 'name', 'department'];

/** The column keys of a report, with the person columns spelled out. */
export const columnKeysOf = (id: ReportId): string[] =>
  REPORT_COLUMNS[id].flatMap((key) => (key === P ? PERSON : [key]));
