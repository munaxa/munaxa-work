import type { ContractView, EmploymentView } from '@work/employment/contracts';

import { codeLabel, headingOf, personCells, personColumns, reportTitle, sheetTitle } from './cells';
import type { ReportRequest } from './request';
import { employedOn, must, scoped, workforceFor, type Employee, type Workforce } from './sources';
import type { CellValue, Sheet } from './xlsx';

/**
 * Report 1: everyone employed on a date, with their job and the contract in force. Contracts
 * (probation and contract end) come from Employment's bulk export, which is the permission it needs.
 */

interface WorkforceExport {
  readonly employments: readonly EmploymentView[];
  readonly contracts: readonly ContractView[];
}

/** The contract in force on a date: the latest one that had started and not ended. */
const contractsOn = (
  contracts: readonly ContractView[],
  date: string,
): Map<string, ContractView> => {
  const out = new Map<string, ContractView>();
  for (const contract of contracts) {
    const from = String(contract.effectiveFrom).slice(0, 10);
    const to =
      contract.effectiveTo === undefined ? undefined : String(contract.effectiveTo).slice(0, 10);
    if (from > date || (to !== undefined && to <= date)) continue;
    const held = out.get(contract.employmentId);
    if (held === undefined || held.startDate <= contract.startDate)
      out.set(contract.employmentId, contract);
  }
  return out;
};

const managerName = (workforce: Workforce, employee: Employee): string => {
  if (employee.managerEmploymentId === undefined) return '';
  const manager = workforce.byEmployment.get(employee.managerEmploymentId);
  return manager?.name ?? manager?.number ?? '';
};

// 1. Employee list --------------------------------------------------------------------------------

export const employeeList = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t, from: asOf } = request;
  const [workforce, exported] = await Promise.all([
    workforceFor(request, asOf),
    must<WorkforceExport>(`/employments/export?asOf=${asOf}`),
  ]);
  const contracts = contractsOn(exported.contracts, asOf);
  const rows = scoped(workforce)
    .filter((employee) => employedOn(employee, asOf))
    .map((employee): CellValue[] => {
      const contract = contracts.get(employee.employmentId);
      return [
        ...personCells(employee, employee.employmentId),
        employee.position ?? '',
        managerName(workforce, employee),
        codeLabel(t, 'employmentType', employee.typeCode),
        codeLabel(t, 'employmentCategory', employee.categoryCode),
        codeLabel(t, 'employmentStatus', employee.status),
        employee.startDate,
        employee.originalHireDate,
        contract?.probationEndDate,
        codeLabel(t, 'probation', contract?.probationOutcome),
        contract?.endDate,
        contract?.workingHoursPerWeek,
      ];
    });

  return [
    {
      name: sheetTitle(t, 'employees'),
      heading: headingOf(request, reportTitle(t, 'employee-list'), { workforce }),
      columns: [
        ...personColumns(t),
        { header: t('admin.reports.column.position'), width: 22 },
        { header: t('admin.reports.column.manager'), width: 24 },
        { header: t('admin.reports.column.contractType'), width: 16 },
        { header: t('admin.reports.column.category'), width: 14 },
        { header: t('admin.reports.column.status'), width: 12 },
        { header: t('admin.reports.column.startDate'), kind: 'date' },
        { header: t('admin.reports.column.firstHired'), kind: 'date' },
        { header: t('admin.reports.column.probationEnds'), kind: 'date' },
        { header: t('admin.reports.column.probation'), width: 12 },
        { header: t('admin.reports.column.contractEnds'), kind: 'date' },
        { header: t('admin.reports.column.weeklyHours'), kind: 'decimal' },
      ],
      rows,
    },
  ];
};
