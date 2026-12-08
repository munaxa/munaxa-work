import type { ReportId } from './catalogue';
import { attendanceSummary, dailyAttendance, lateEarly } from './time-reports';
import { claims } from './claims-report';
import { leaveBalances, leaveTaken, whoIsOff } from './leave-reports';
import { comingDates } from './coming-dates-report';
import { employeeList } from './employee-list-report';
import { headcount, joinersLeavers } from './people-reports';
import { payrollSummary, socialSecurity } from './pay-reports';
import { bankTransfer } from './bank-transfer-report';
import { payrollJournal } from './journal-report';
import { taxWithholding, taxYear } from './tax-reports';
import { payrollCost } from './cost-report';
import { salaryChanges } from './salary-changes-report';
import { payAudit } from './pay-audit-report';
import type { ReportRequest } from './request';
import type { Sheet, Workbook } from './xlsx';

const BUILDERS: Readonly<Record<ReportId, (request: ReportRequest) => Promise<Sheet[]>>> = {
  'employee-list': employeeList,
  headcount,
  'joiners-leavers': joinersLeavers,
  'coming-dates': comingDates,
  'daily-attendance': dailyAttendance,
  'late-early': lateEarly,
  'attendance-summary': attendanceSummary,
  'leave-balances': leaveBalances,
  'leave-taken': leaveTaken,
  'who-is-off': whoIsOff,
  claims,
  'payroll-summary': payrollSummary,
  'social-security': socialSecurity,
  'salary-changes': salaryChanges,
  'payroll-journal': payrollJournal,
  'bank-transfer': bankTransfer,
  'tax-withholding': taxWithholding,
  'tax-year': taxYear,
  'payroll-cost': payrollCost,
  'pay-audit': payAudit,
};

/** The report as a workbook: right to left for an Arabic reader. */
export const buildReport = async (id: ReportId, request: ReportRequest): Promise<Workbook> => ({
  sheets: await BUILDERS[id](request),
  rightToLeft: request.language === 'ar',
  author: 'Munaxa Work',
});
