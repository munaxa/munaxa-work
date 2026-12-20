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
import { absence, missedPunches, overtime } from './time-more-reports';
import { shiftRoster } from './shift-roster-report';
import { endOfService, leaveLiability, loansOutstanding, salaryRegister } from './money-reports';
import { assetsHeld, birthdays } from './people-more-reports';
import type { ReportRequest } from './request';
import { employmentOf, type EmploymentSnapshotBody } from '../shell/employment-snapshot';
import { must, nameIn } from './sources';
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
  absence,
  overtime,
  'missed-punches': missedPunches,
  'shift-roster': shiftRoster,
  'salary-register': salaryRegister,
  'leave-liability': leaveLiability,
  'end-of-service': endOfService,
  'loans-outstanding': loansOutstanding,
  birthdays,
  'assets-held': assetsHeld,
};

/**
 * The chosen employee as the title block names them, read with the reader's own sign-in: an
 * employee the reader may not open refuses the whole report rather than producing an empty file.
 */
const withEmployee = async (request: ReportRequest): Promise<ReportRequest> => {
  if (request.employmentId === undefined) return request;
  const job = employmentOf(
    await must<EmploymentSnapshotBody>(`/employments/${encodeURIComponent(request.employmentId)}`),
  );
  if (job === undefined) return request;
  const name = nameIn(job.personName, request.language);
  return {
    ...request,
    employeeLabel: [job.employmentNumber, name].filter((part) => part !== undefined).join(' · '),
  };
};

/** The report as a workbook: right to left for an Arabic reader. */
export const buildReport = async (id: ReportId, request: ReportRequest): Promise<Workbook> => ({
  sheets: await BUILDERS[id](await withEmployee(request)),
  rightToLeft: request.language === 'ar',
  author: 'Munaxa Work',
});
