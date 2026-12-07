import type { ContractView, EmploymentView } from '@work/employment/contracts';
import type { PersonProfileView, PersonView } from '@work/people/contracts';

import {
  codeLabel,
  headingOf,
  personCells,
  personColumns,
  reportTitle,
  sheetTitle,
  subTitle,
} from './cells';
import type { ReportRequest } from './request';
import { daysBetween } from './request';
import {
  allPages,
  employedOn,
  inBatches,
  may,
  must,
  scoped,
  type Employee,
  workforceFor,
  type Workforce,
} from './sources';
import type { CellValue, Sheet } from './xlsx';

/**
 * The people reports: who works here, how many, who joined and left, and what dates are coming.
 *
 * Contracts (probation and contract end) come from Employment's bulk export, which is the
 * permission these reports need. Gender comes from People only for a reader allowed sensitive
 * fields; nationality and identity-document expiry only for a reader allowed those sections of a
 * person's file. A section the reader may not see is left out and the heading says so.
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

// 2. Headcount -------------------------------------------------------------------------------------

const PROFILE_LIMIT = 1000;

/** A person's file, one read per person, eight at a time, for those the report is about. */
export const profilesOf = async (
  people: readonly Employee[],
): Promise<{ readonly profiles: Map<string, PersonProfileView>; readonly cut: boolean }> => {
  const wanted = [...new Set(people.map((employee) => employee.personId))];
  const read = wanted.slice(0, PROFILE_LIMIT);
  const found = await inBatches(read, 8, async (personId) =>
    may<PersonProfileView>(`/people/${encodeURIComponent(personId)}/profile`),
  );
  const profiles = new Map<string, PersonProfileView>();
  found.forEach((profile, index) => {
    const personId = read[index];
    if (profile !== undefined && personId !== undefined) profiles.set(personId, profile);
  });
  return { profiles, cut: wanted.length > read.length };
};

interface Counted {
  readonly request: ReportRequest;
  readonly workforce: Workforce;
  readonly total: number;
}

const countSheet = (
  counted: Counted,
  key: string,
  label: string,
  counts: ReadonlyMap<string, number>,
): Sheet => {
  const { request, workforce, total } = counted;
  const { t } = request;
  return {
    name: sheetTitle(t, key),
    heading: headingOf(request, subTitle(t, 'headcount', key), { workforce }),
    columns: [
      { header: label, width: 30 },
      { header: t('admin.reports.column.headcount'), kind: 'integer', width: 12 },
      { header: t('admin.reports.column.share'), kind: 'percent', width: 12 },
    ],
    rows: [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([group, count]) => [group, count, total === 0 ? 0 : count / total]),
  };
};

const tally = (values: readonly string[]): Map<string, number> => {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
};

const countryName = (code: string, language: string): string => {
  try {
    return new Intl.DisplayNames([language], { type: 'region' }).of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
};

const headcountSummary = (counted: Counted, people: readonly Employee[]): Sheet => {
  const { request, workforce, total } = counted;
  const { t } = request;
  return {
    name: sheetTitle(t, 'summary'),
    heading: headingOf(request, reportTitle(t, 'headcount'), { workforce }),
    columns: [
      { header: t('admin.reports.column.measure'), width: 34 },
      { header: t('admin.reports.column.headcount'), kind: 'integer', width: 12 },
    ],
    rows: [
      [t('admin.reports.measure.total'), total],
      [t('admin.reports.measure.active'), people.filter((p) => p.status === 'active').length],
      [t('admin.reports.measure.suspended'), people.filter((p) => p.status === 'suspended').length],
    ],
  };
};

/** Gender is a sensitive field: present only for a reader People allows it to. */
const genderSheet = async (
  counted: Counted,
  people: readonly Employee[],
): Promise<Sheet | undefined> => {
  const { t } = counted.request;
  const register = await allPages<PersonView>('/people', { required: false });
  const genders = new Map(
    (register?.items ?? []).flatMap((person) =>
      person.genderCode === undefined ? [] : [[person.personId, person.genderCode] as const],
    ),
  );
  if (genders.size === 0) return undefined;
  const none = t('admin.reports.value.notSet');
  const values = people.map((p) => codeLabel(t, 'gender', genders.get(p.personId)) ?? none);
  return countSheet(counted, 'byGender', t('admin.reports.column.gender'), tally(values));
};

const nationalityOf = (profile: PersonProfileView | undefined): string | undefined => {
  const held = profile?.nationalities?.filter((n) => !n.withdrawn) ?? [];
  return (held.find((n) => n.isPrimary) ?? held[0])?.countryCode;
};

const nationalitySheet = async (
  counted: Counted,
  people: readonly Employee[],
): Promise<Sheet | undefined> => {
  const { t, language } = counted.request;
  const { profiles } = await profilesOf(people);
  const seen = [...profiles.values()].some((profile) => profile.nationalities !== undefined);
  if (!seen) return undefined;
  const none = t('admin.reports.value.notSet');
  const values = people.map((p) => {
    const code = nationalityOf(profiles.get(p.personId));
    return code === undefined ? none : countryName(code, language);
  });
  return countSheet(counted, 'byNationality', t('admin.reports.column.nationality'), tally(values));
};

export const headcount = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t, from: asOf } = request;
  // Asked for its permission: the people reports are the bulk export's, not every reader's.
  await must<unknown>(`/employments/export?asOf=${asOf}`);
  const workforce = await workforceFor(request, asOf);
  const people = scoped(workforce).filter((employee) => employedOn(employee, asOf));
  const counted: Counted = { request, workforce, total: people.length };
  const none = t('admin.reports.value.notSet');
  const typeOf = (p: Employee) => codeLabel(t, 'employmentType', p.typeCode) ?? none;

  const [gender, nationality] = await Promise.all([
    genderSheet(counted, people),
    nationalitySheet(counted, people),
  ]);
  const summary = headcountSummary(counted, people);
  const withheld = gender === undefined || nationality === undefined;
  return [
    withheld
      ? { ...summary, heading: [...summary.heading, t('admin.reports.heading.someWithheld')] }
      : summary,
    countSheet(
      counted,
      'byDepartment',
      t('admin.reports.column.department'),
      tally(people.map((p) => p.department || none)),
    ),
    countSheet(
      counted,
      'byPosition',
      t('admin.reports.column.position'),
      tally(people.map((p) => p.position || none)),
    ),
    countSheet(
      counted,
      'byContractType',
      t('admin.reports.column.contractType'),
      tally(people.map(typeOf)),
    ),
    ...(gender === undefined ? [] : [gender]),
    ...(nationality === undefined ? [] : [nationality]),
  ];
};

// 3. Joiners and leavers ---------------------------------------------------------------------------

const yearsBetween = (from: string, to: string): number =>
  Math.round((daysBetween(from, to) / 365.25) * 10) / 10;

interface Movement {
  readonly request: ReportRequest;
  readonly workforce: Workforce;
  readonly joiners: readonly Employee[];
  readonly leavers: readonly Employee[];
  readonly atStart: number;
  readonly atEnd: number;
}

const movementSummary = (m: Movement): Sheet => {
  const { t } = m.request;
  const average = (m.atStart + m.atEnd) / 2;
  const rate = average === 0 ? 0 : Math.round((m.leavers.length / average) * 10_000) / 100;
  return {
    name: sheetTitle(t, 'summary'),
    heading: headingOf(m.request, reportTitle(t, 'joiners-leavers'), {
      workforce: m.workforce,
      notes: [t('admin.reports.heading.turnoverRule')],
    }),
    columns: [
      { header: t('admin.reports.column.measure'), width: 40 },
      { header: t('admin.reports.column.value'), kind: 'decimal', width: 14 },
    ],
    rows: [
      [t('admin.reports.measure.headcountStart'), m.atStart],
      [t('admin.reports.measure.headcountEnd'), m.atEnd],
      [t('admin.reports.measure.joiners'), m.joiners.length],
      [t('admin.reports.measure.leavers'), m.leavers.length],
      [t('admin.reports.measure.averageHeadcount'), average],
      [t('admin.reports.measure.turnoverRate'), rate],
    ],
  };
};

const joinersSheet = (m: Movement): Sheet => {
  const { t } = m.request;
  return {
    name: sheetTitle(t, 'joiners'),
    heading: headingOf(m.request, subTitle(t, 'joiners-leavers', 'joiners'), {
      workforce: m.workforce,
    }),
    columns: [
      ...personColumns(t),
      { header: t('admin.reports.column.position'), width: 22 },
      { header: t('admin.reports.column.contractType'), width: 16 },
      { header: t('admin.reports.column.startDate'), kind: 'date' },
    ],
    rows: m.joiners.map((p) => [
      ...personCells(p, p.employmentId),
      p.position ?? '',
      codeLabel(t, 'employmentType', p.typeCode),
      p.startDate,
    ]),
  };
};

const leaversSheet = (m: Movement): Sheet => {
  const { t } = m.request;
  return {
    name: sheetTitle(t, 'leavers'),
    heading: headingOf(m.request, subTitle(t, 'joiners-leavers', 'leavers'), {
      workforce: m.workforce,
    }),
    columns: [
      ...personColumns(t),
      { header: t('admin.reports.column.position'), width: 22 },
      { header: t('admin.reports.column.firstHired'), kind: 'date' },
      { header: t('admin.reports.column.endDate'), kind: 'date' },
      { header: t('admin.reports.column.endReason'), width: 22 },
      { header: t('admin.reports.column.yearsOfService'), kind: 'decimal' },
    ],
    rows: m.leavers.map((p) => [
      ...personCells(p, p.employmentId),
      p.position ?? '',
      p.originalHireDate,
      p.endDate,
      codeLabel(t, 'endReason', p.endReasonCode),
      p.endDate === undefined ? undefined : yearsBetween(p.originalHireDate, p.endDate),
    ]),
  };
};

const reasonsSheet = (m: Movement): Sheet => {
  const { t } = m.request;
  const none = t('admin.reports.value.notSet');
  const reasons = tally(m.leavers.map((p) => codeLabel(t, 'endReason', p.endReasonCode) ?? none));
  return {
    name: sheetTitle(t, 'leaversByReason'),
    heading: headingOf(m.request, subTitle(t, 'joiners-leavers', 'leaversByReason'), {
      workforce: m.workforce,
    }),
    columns: [
      { header: t('admin.reports.column.endReason'), width: 30 },
      { header: t('admin.reports.column.headcount'), kind: 'integer', width: 12 },
    ],
    rows: [...reasons.entries()].sort((a, b) => b[1] - a[1]),
  };
};

export const joinersLeavers = async (request: ReportRequest): Promise<Sheet[]> => {
  const { from, to } = request;
  await must<unknown>(`/employments/export?asOf=${to}`);
  const workforce = await workforceFor(request, to);
  const people = scoped(workforce);
  const movement: Movement = {
    request,
    workforce,
    joiners: people.filter((p) => p.startDate >= from && p.startDate <= to),
    leavers: people.filter((p) => p.endDate !== undefined && p.endDate >= from && p.endDate <= to),
    atStart: people.filter((p) => employedOn(p, from)).length,
    atEnd: people.filter((p) => employedOn(p, to)).length,
  };
  return [
    movementSummary(movement),
    joinersSheet(movement),
    leaversSheet(movement),
    reasonsSheet(movement),
  ];
};
